import { isRsvpStatus, type EventRsvp } from "@/lib/rsvps";
import type { Tables } from "@/types/database";

export type NotificationCategory = "events" | "invites" | "lists" | "nudges";
export type NotificationPrefs = Record<NotificationCategory, boolean>;
export type AppNotification = Tables<"notifications">;

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  events: true,
  invites: true,
  lists: false,
  nudges: true,
};

const LOCAL_NOTIFICATION_PREFS_KEY = "wecalendar.pref.notifications";

export function normalizeNotificationPrefs(raw: unknown): NotificationPrefs {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    events: typeof obj.events === "boolean" ? obj.events : DEFAULT_NOTIFICATION_PREFS.events,
    invites: typeof obj.invites === "boolean" ? obj.invites : DEFAULT_NOTIFICATION_PREFS.invites,
    lists: typeof obj.lists === "boolean" ? obj.lists : DEFAULT_NOTIFICATION_PREFS.lists,
    nudges: typeof obj.nudges === "boolean" ? obj.nudges : DEFAULT_NOTIFICATION_PREFS.nudges,
  };
}

export function readLocalNotificationPrefs(): NotificationPrefs {
  if (typeof window === "undefined") return { ...DEFAULT_NOTIFICATION_PREFS };
  try {
    const raw = window.localStorage.getItem(LOCAL_NOTIFICATION_PREFS_KEY);
    if (!raw) return { ...DEFAULT_NOTIFICATION_PREFS };
    return normalizeNotificationPrefs(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
}

export function writeLocalNotificationPrefs(prefs: NotificationPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      LOCAL_NOTIFICATION_PREFS_KEY,
      JSON.stringify(normalizeNotificationPrefs(prefs)),
    );
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

export function isMissingColumnOrRelationError(
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === "42P01" ||
    error.code === "42703" ||
    error.code === "PGRST204" ||
    error.code === "PGRST205"
  );
}

export function countUnreadNotifications(
  items: readonly Pick<AppNotification, "read_at">[],
): number {
  let count = 0;
  for (const item of items) {
    if (!item.read_at) count += 1;
  }
  return count;
}

export function formatNotificationRelativeTime(
  createdAtIso: string,
  nowMs: number = Date.now(),
): string {
  const createdMs = new Date(createdAtIso).getTime();
  if (!Number.isFinite(createdMs)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(createdMs).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

export function unansweredMemberIdsForEvent(
  eventId: string,
  memberIds: readonly string[],
  rsvps: readonly Pick<EventRsvp, "event_id" | "user_id" | "status">[],
  currentUserId?: string | null,
): string[] {
  const respondedUserIds = new Set<string>();
  for (const row of rsvps) {
    if (row.event_id === eventId && isRsvpStatus(row.status)) {
      respondedUserIds.add(row.user_id);
    }
  }

  const uniqueUnanswered: string[] = [];
  const seen = new Set<string>();
  for (const memberId of memberIds) {
    if (seen.has(memberId)) continue;
    seen.add(memberId);
    if (currentUserId && memberId === currentUserId) continue;
    if (respondedUserIds.has(memberId)) continue;
    uniqueUnanswered.push(memberId);
  }
  return uniqueUnanswered;
}

export type NotificationNavigationTarget = {
  switchToGroupId: string | null;
  screenView: "calendar" | "notes" | "lists";
  eventId: string | null;
  noteId: string | null;
  deferEventOpenForGroupId: string | null;
  reloadEventsForGroupId: string | null;
  deferNoteOpenForGroupId: string | null;
  reloadNotesForGroupId: string | null;
};

export function resolveNotificationNavigation(
  notification: Pick<AppNotification, "group_id" | "event_id" | "note_id"> & {
    category?: AppNotification["category"];
  },
  context: {
    activeGroupId: string | null;
    memberGroupIds: readonly string[];
    loadedEventIds?: readonly string[];
    loadedNoteIds?: readonly string[];
  },
): NotificationNavigationTarget | null {
  const targetGroupId = notification.group_id;
  if (targetGroupId && !context.memberGroupIds.includes(targetGroupId)) {
    return null;
  }

  const switchToGroupId =
    targetGroupId && targetGroupId !== context.activeGroupId ? targetGroupId : null;
  const effectiveGroupId = targetGroupId ?? context.activeGroupId;

  if (notification.note_id) {
    let deferNoteOpenForGroupId: string | null = null;
    let reloadNotesForGroupId: string | null = null;

    if (switchToGroupId) {
      deferNoteOpenForGroupId = switchToGroupId;
    } else if (
      effectiveGroupId &&
      context.loadedNoteIds &&
      !context.loadedNoteIds.includes(notification.note_id)
    ) {
      deferNoteOpenForGroupId = effectiveGroupId;
      reloadNotesForGroupId = effectiveGroupId;
    }

    return {
      switchToGroupId,
      screenView: "notes",
      eventId: null,
      noteId: notification.note_id,
      deferEventOpenForGroupId: null,
      reloadEventsForGroupId: null,
      deferNoteOpenForGroupId,
      reloadNotesForGroupId,
    };
  }

  if (notification.category === "lists" && !notification.event_id) {
    return {
      switchToGroupId,
      screenView: "lists",
      eventId: null,
      noteId: null,
      deferEventOpenForGroupId: null,
      reloadEventsForGroupId: null,
      deferNoteOpenForGroupId: null,
      reloadNotesForGroupId: null,
    };
  }

  const eventId = notification.event_id ?? null;
  let deferEventOpenForGroupId: string | null = null;
  let reloadEventsForGroupId: string | null = null;

  if (eventId) {
    if (switchToGroupId) {
      deferEventOpenForGroupId = switchToGroupId;
    } else if (
      effectiveGroupId &&
      context.loadedEventIds &&
      !context.loadedEventIds.includes(eventId)
    ) {
      deferEventOpenForGroupId = effectiveGroupId;
      reloadEventsForGroupId = effectiveGroupId;
    }
  }

  return {
    switchToGroupId,
    screenView: "calendar",
    eventId,
    noteId: null,
    deferEventOpenForGroupId,
    reloadEventsForGroupId,
    deferNoteOpenForGroupId: null,
    reloadNotesForGroupId: null,
  };
}

export type PendingOpenTarget = {
  groupId: string;
  targetId: string;
};

export function consumePendingOpenTarget<T extends { id: string }>(
  pending: PendingOpenTarget | null,
  groupId: string,
  rows: readonly T[],
): {
  matched: T | null;
  nextPending: PendingOpenTarget | null;
} {
  if (!pending || pending.groupId !== groupId) {
    return { matched: null, nextPending: pending };
  }
  const matched = rows.find((row) => row.id === pending.targetId) ?? null;
  if (!matched) {
    return { matched: null, nextPending: pending };
  }
  return { matched, nextPending: null };
}
