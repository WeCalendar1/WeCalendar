import type { Json, Tables } from "@/types/database";

export type NoteFolder = Tables<"note_folders">;
export type Note = Tables<"notes">;
export type NoteVisibility = Note["visibility"];

/** Google Drive–style folder color presets */
export const FOLDER_COLOR_PALETTE = [
  "#80868B",
  "#E66550",
  "#F6BF26",
  "#FAD165",
  "#16A765",
  "#7BD148",
  "#42D692",
  "#4A86E8",
  "#6D9EEB",
  "#A479E2",
  "#F691B2",
  "#AC725E",
] as const;

export type FolderColor = (typeof FOLDER_COLOR_PALETTE)[number];

export const DEFAULT_FOLDER_COLOR: FolderColor = FOLDER_COLOR_PALETTE[0];

export function normalizeFolderColor(color: string | null | undefined): FolderColor {
  const upper = color?.toUpperCase();
  const match = FOLDER_COLOR_PALETTE.find((c) => c.toUpperCase() === upper);
  return match ?? DEFAULT_FOLDER_COLOR;
}

export type NotesFilter =
  | { type: "all" }
  | { type: "pinned" }
  | { type: "recent" }
  | { type: "shared" }
  | { type: "private" }
  | { type: "folder"; folderId: string }
  | { type: "event"; eventId: string }
  | { type: "date"; date: string }
  | { type: "trash" };

export const EMPTY_TIPTAP_DOC: Json = { type: "doc", content: [] };

export function noteTitle(note: Pick<Note, "title" | "content">): string {
  const trimmed = note.title.trim();
  if (trimmed) return trimmed;
  const preview = notePreviewText(note.content);
  if (preview) return preview.slice(0, 60);
  return "New Note";
}

export function notePreviewText(content: Json): string {
  if (!content || typeof content !== "object" || Array.isArray(content)) return "";
  const doc = content as { type?: string; content?: unknown[] };
  if (doc.type !== "doc" || !Array.isArray(doc.content)) return "";
  const parts: string[] = [];
  walkNodes(doc.content, parts);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function walkNodes(nodes: unknown[], parts: string[]): void {
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const n = node as { type?: string; text?: string; content?: unknown[] };
    if (n.type === "text" && typeof n.text === "string") {
      parts.push(n.text);
    }
    if (Array.isArray(n.content)) {
      walkNodes(n.content, parts);
    }
  }
}

export function formatNoteDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  const sameYear = date.getFullYear() === now.getFullYear();
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

export function notePatchBumpsUpdatedAt(
  patch: Partial<Pick<Note, "title" | "content" | "folder_id" | "event_id" | "linked_date" | "visibility" | "is_pinned">>,
): boolean {
  return patch.title !== undefined || patch.content !== undefined;
}

export function serializeNoteContent(content: Json): string {
  return JSON.stringify(content ?? EMPTY_TIPTAP_DOC);
}

export function noteContentsEqual(a: Json, b: Json): boolean {
  return serializeNoteContent(a) === serializeNoteContent(b);
}

export function filterNoOpNotePatch(
  note: Pick<Note, "title" | "content">,
  patch: Partial<Pick<Note, "title" | "content" | "folder_id" | "event_id" | "linked_date" | "visibility" | "is_pinned">>,
): Partial<Pick<Note, "title" | "content" | "folder_id" | "event_id" | "linked_date" | "visibility" | "is_pinned">> {
  const next = { ...patch };
  if (next.title !== undefined && next.title === note.title) delete next.title;
  if (next.content !== undefined && noteContentsEqual(next.content, note.content)) delete next.content;
  return next;
}

export function isEmptyNotePatch(
  patch: Partial<Pick<Note, "title" | "content" | "folder_id" | "event_id" | "place_id" | "linked_date" | "visibility" | "is_pinned">>,
): boolean {
  return Object.keys(patch).length === 0;
}

/** Keep in-progress title/content on the open note unless the server row is newer (and no local edit/save is pending). */
export function mergeIncomingNotes(
  prev: Note[],
  incoming: Note[],
  activeId: string | null,
  preserveActiveDraft = false,
): Note[] {
  if (!activeId) return incoming;
  const local = prev.find((note) => note.id === activeId);
  const remote = incoming.find((note) => note.id === activeId);
  if (!local || !remote) return incoming;
  if (!preserveActiveDraft && Date.parse(remote.updated_at) > Date.parse(local.updated_at)) {
    return incoming;
  }
  return incoming.map((note) =>
    note.id === activeId
      ? { ...note, title: local.title, content: local.content }
      : note,
  );
}

export type NotesSort =
  | "updated"
  | "updated-oldest"
  | "title-asc"
  | "title-desc"
  | "length-asc"
  | "length-desc"
  | "created-newest"
  | "created-oldest";

export const DEFAULT_NOTES_SORT: NotesSort = "updated";

export const NOTES_SORT_OPTIONS: { value: NotesSort; label: string }[] = [
  { value: "updated", label: "Date edited (newest)" },
  { value: "updated-oldest", label: "Date edited (oldest)" },
  { value: "title-asc", label: "Title (A–Z)" },
  { value: "title-desc", label: "Title (Z–A)" },
  { value: "length-desc", label: "Length (longest)" },
  { value: "length-asc", label: "Length (shortest)" },
  { value: "created-newest", label: "Date created (newest)" },
  { value: "created-oldest", label: "Date created (oldest)" },
];

export function noteCharacterCount(note: Pick<Note, "title" | "content">): number {
  return note.title.length + notePreviewText(note.content).length;
}

export function sortNotesForList(
  notes: Note[],
  sort: NotesSort = DEFAULT_NOTES_SORT,
): Note[] {
  const tieBreak = (a: Note, b: Note) => a.id.localeCompare(b.id);

  return [...notes].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;

    switch (sort) {
      case "title-asc": {
        const cmp = noteTitle(a).localeCompare(noteTitle(b), undefined, { sensitivity: "base" });
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "title-desc": {
        const cmp = noteTitle(b).localeCompare(noteTitle(a), undefined, { sensitivity: "base" });
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "length-asc": {
        const cmp = noteCharacterCount(a) - noteCharacterCount(b);
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "length-desc": {
        const cmp = noteCharacterCount(b) - noteCharacterCount(a);
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "created-oldest": {
        const cmp = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "created-newest": {
        const cmp = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "updated-oldest": {
        const cmp = new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
      case "updated":
      default: {
        const cmp = new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
        return cmp !== 0 ? cmp : tieBreak(a, b);
      }
    }
  });
}

export function filterNotes(notes: Note[], filter: NotesFilter): Note[] {
  if (filter.type === "trash") {
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return notes.filter((n) => n.deleted_at && new Date(n.deleted_at).getTime() >= weekAgo);
  }

  // For all other views, hide deleted notes
  const activeNotes = notes.filter((n) => !n.deleted_at);

  switch (filter.type) {
    case "all":
      return activeNotes;
    case "pinned":
      return activeNotes.filter((n) => n.is_pinned);
    case "recent": {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      return activeNotes.filter((n) => new Date(n.updated_at).getTime() >= weekAgo);
    }
    case "shared":
      return activeNotes.filter((n) => n.visibility === "shared");
    case "private":
      return activeNotes.filter((n) => n.visibility === "private");
    case "folder":
      return activeNotes.filter((n) => n.folder_id === filter.folderId);
    case "event":
      return activeNotes.filter((n) => n.event_id === filter.eventId);
    case "date":
      return activeNotes.filter((n) => n.linked_date === filter.date);
    default:
      return activeNotes;
  }
}

export function searchNotes(notes: Note[], query: string): Note[] {
  const q = query.trim().toLowerCase();
  if (!q) return notes;
  return notes.filter((note) => {
    const title = note.title.toLowerCase();
    const preview = notePreviewText(note.content).toLowerCase();
    return title.includes(q) || preview.includes(q);
  });
}

export const NOTE_DRAG_MIME = "application/x-wecalendar-note-id";
export const NOTE_DRAG_IDS_MIME = "application/x-wecalendar-note-ids";
export const NOTE_DROP_REMOVE = "__remove__";

export function noteIdsForDrag(
  noteId: string,
  selectionMode: boolean,
  selectedNoteIds: ReadonlySet<string>,
): string[] {
  if (selectionMode && selectedNoteIds.has(noteId) && selectedNoteIds.size > 0) {
    return [...selectedNoteIds];
  }
  return [noteId];
}

export function writeNoteDragData(dataTransfer: DataTransfer, noteIds: string[]): void {
  const uniqueIds = [...new Set(noteIds)];
  if (uniqueIds.length === 0) return;
  dataTransfer.setData(NOTE_DRAG_MIME, uniqueIds[0]!);
  dataTransfer.setData(NOTE_DRAG_IDS_MIME, JSON.stringify(uniqueIds));
  dataTransfer.effectAllowed = "move";
}

export function readNoteDragIds(
  dataTransfer: DataTransfer,
  fallbackIds: readonly string[] = [],
): string[] {
  const bulk = dataTransfer.getData(NOTE_DRAG_IDS_MIME);
  if (bulk) {
    try {
      const parsed: unknown = JSON.parse(bulk);
      if (Array.isArray(parsed) && parsed.every((id) => typeof id === "string")) {
        return [...new Set(parsed)];
      }
    } catch {
      // fall through to single-id payload
    }
  }

  const single = dataTransfer.getData(NOTE_DRAG_MIME);
  if (single) return [single];
  return [...new Set(fallbackIds)];
}

export function foldersForNote(
  note: Pick<Note, "visibility">,
  folders: NoteFolder[],
): NoteFolder[] {
  return folders.filter((folder) => folder.visibility === note.visibility);
}

export function folderForNote(
  note: Pick<Note, "folder_id">,
  folders: NoteFolder[],
): NoteFolder | null {
  if (!note.folder_id) return null;
  return folders.find((folder) => folder.id === note.folder_id) ?? null;
}

export function folderNameForNote(
  note: Pick<Note, "folder_id">,
  folders: NoteFolder[],
): string | null {
  return folderForNote(note, folders)?.name ?? null;
}

export function noteShowsPrivateLock(
  note: Pick<Note, "visibility" | "folder_id">,
  folders: NoteFolder[],
): boolean {
  if (note.visibility === "private") return true;
  return folderForNote(note, folders)?.visibility === "private";
}

export function folderBadgeStyle(color: string | null | undefined): {
  background: string;
  color: string;
  border: string;
} {
  const normalized = normalizeFolderColor(color);
  return {
    background: `${normalized}22`,
    color: normalized,
    border: `1px solid ${normalized}55`,
  };
}

export function canMoveNoteToFolder(
  note: Pick<Note, "visibility">,
  folder: NoteFolder,
): boolean {
  return note.visibility === folder.visibility;
}

export type BulkMoveFolderResult =
  | { ok: true; visibility: Note["visibility"]; folders: NoteFolder[] }
  | { ok: false; reason: "empty" | "mixed-visibility" };

export function bulkMoveFolderOptions(
  notes: Pick<Note, "visibility">[],
  folders: NoteFolder[],
): BulkMoveFolderResult {
  if (notes.length === 0) return { ok: false, reason: "empty" };
  const visibilities = new Set(notes.map((note) => note.visibility));
  if (visibilities.size > 1) return { ok: false, reason: "mixed-visibility" };
  const visibility = notes[0]!.visibility;
  return { ok: true, visibility, folders: foldersForNote({ visibility }, folders) };
}

export function filterLabel(filter: NotesFilter, folders: NoteFolder[]): string {
  switch (filter.type) {
    case "all":
      return "All Notes";
    case "pinned":
      return "Pinned";
    case "recent":
      return "Recent";
    case "shared":
      return "Shared";
    case "private":
      return "Private";
    case "folder": {
      const folder = folders.find((f) => f.id === filter.folderId);
      return folder?.name ?? "Folder";
    }
    case "event":
      return "Event Notes";
    case "date":
      return new Date(filter.date + "T12:00:00").toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
      });
    case "trash":
      return "Trash";
    default:
      return "Notes";
  }
}

/**
 * Filters notes based on active tags inherited through linked events.
 * Notes without a linked event always pass through tag filters.
 */
export function filterNotesByTags(
  notes: Note[],
  activeTagIds: string[],
  eventTags: { event_id: string; tag_id: string }[],
): Note[] {
  if (activeTagIds.length === 0) return notes;
  const activeSet = new Set(activeTagIds);
  return notes.filter((note) => {
    if (!note.event_id) return true;
    const noteEventTagIds = eventTags
      .filter((et) => et.event_id === note.event_id)
      .map((et) => et.tag_id);
    return noteEventTagIds.some((id) => activeSet.has(id));
  });
}
