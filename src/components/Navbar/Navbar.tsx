"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { CalendarMode, ScreenView } from "@/lib/calendar";
import {
  countUnreadNotifications,
  formatNotificationRelativeTime,
  type AppNotification,
} from "@/lib/notifications";
import { createClient } from "@/lib/supabase/client";

// ─── View Mode Picker (Calendar only) ───────────────────────────────────────

const MODES: { id: CalendarMode; label: string }[] = [
  { id: "day",   label: "Day"   },
  { id: "week",  label: "Week"  },
  { id: "month", label: "Month" },
  { id: "year",  label: "Year"  },
];

function ViewModePicker({
  calendarMode,
  onCalendarModeChange,
}: {
  calendarMode: CalendarMode;
  onCalendarModeChange: (mode: CalendarMode) => void;
}) {
  return (
    <div className="segmented" role="group" aria-label="Calendar view">
      {MODES.map((mode) => (
        <button
          key={mode.id}
          type="button"
          className="segmented-item pressable"
          data-active={calendarMode === mode.id}
          aria-pressed={calendarMode === mode.id}
          onClick={() => onCalendarModeChange(mode.id)}
        >
          {mode.label}
        </button>
      ))}
    </div>
  );
}

// ─── Screen switcher ─────────────────────────────────────────────────────────

const SCREENS: { id: ScreenView; label: string; icon: ReactNode }[] = [
  {
    id: "calendar",
    label: "Calendar",
    icon: (
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M3 9h18M8 3v4M16 3v4" />
      </svg>
    ),
  },
  {
    id: "notes",
    label: "Notes",
    icon: (
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
      </svg>
    ),
  },
  {
    id: "lists",
    label: "Lists",
    icon: (
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 6h11M9 12h11M9 18h11" />
        <path d="M3.5 6l1.5 1.5L7 5M3.5 12l1.5 1.5L7 11M3.5 18l1.5 1.5L7 17" />
      </svg>
    ),
  },
  {
    id: "map",
    label: "Map",
    icon: (
      <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3z" />
        <path d="M9 3v15M15 6v15" />
      </svg>
    ),
  },
];

function ScreenSwitcher({
  screenView,
  onScreenViewChange,
  eventViewerOpen,
  onToggleEventViewer,
}: {
  screenView: ScreenView;
  onScreenViewChange: (v: ScreenView) => void;
  eventViewerOpen?: boolean;
  onToggleEventViewer?: () => void;
}) {
  return (
    <div
      role="group"
      aria-label="Screen view"
      className="relative flex items-center gap-0.5 p-0.5"
      style={{
        borderRadius: "var(--radius-lg)",
        background: "var(--surface-3)",
        boxShadow: "inset 0 0 0 0.5px var(--hairline)",
      }}
    >
      {SCREENS.map((screen) => {
        // The calendar icon is only "active" if the event viewer is open.
        // For other screens, it's active if it matches the current screenView.
        const active =
          screen.id === "calendar"
            ? screenView === "calendar" && Boolean(eventViewerOpen)
            : screenView === screen.id;

        return (
          <button
            key={screen.id}
            type="button"
            onClick={() => {
              if (screen.id === "calendar") {
                if (screenView === "calendar") {
                  onToggleEventViewer?.();
                } else {
                  onScreenViewChange("calendar");
                }
              } else {
                onScreenViewChange(screen.id);
              }
            }}
            aria-label={
              screen.id === "calendar"
                ? eventViewerOpen
                  ? "Hide event viewer"
                  : "Show event viewer"
                : screen.label
            }
            aria-pressed={active}
            title={
              screen.id === "calendar"
                ? eventViewerOpen
                  ? "Hide event list"
                  : "Show event list"
                : screen.label
            }
            className="relative flex h-8 w-8 items-center justify-center"
            style={{
              borderRadius: "var(--radius-md)",
              cursor: "pointer",
              color: active ? "var(--accent)" : "var(--text-secondary)",
              background: "transparent",
              border: "none",
              zIndex: 1,
              transition: "color var(--duration-fast) var(--ease-out)",
            }}
          >
            {active && (
              <motion.div
                layoutId="screen-tab-indicator"
                className="absolute inset-0"
                style={{
                  borderRadius: "var(--radius-md)",
                  background: "var(--surface)",
                  boxShadow: "var(--shadow-sm)",
                  zIndex: -1,
                }}
                transition={{ type: "spring", bounce: 0, duration: 0.32 }}
              />
            )}
            {screen.icon}
          </button>
        );
      })}
    </div>
  );
}

// ─── Snapshot Button ──────────────────────────────────────────────────────────

type SnapshotState = "idle" | "capturing" | "done";

function SnapshotButton({ label }: { label: string }) {
  const [state, setState] = useState<SnapshotState>("idle");

  const handleCapture = useCallback(async () => {
    if (state !== "idle") return;
    setState("capturing");
    try {
      const target = document.querySelector<HTMLElement>("[data-snapshot-target]");
      if (!target) { setState("idle"); return; }

      // Lazy-load html2canvas-pro to keep initial bundle light.
      // (The -pro fork understands oklch()/color-mix(), which Tailwind v4 emits.)
      const { default: html2canvas } = await import("html2canvas-pro");
      const canvas = await html2canvas(target, {
        useCORS: true,
        scale: window.devicePixelRatio ?? 2,
        backgroundColor: null,
        logging: false,
      });

      const slug = label.replace(/[^a-zA-Z0-9]/g, "-").toLowerCase();
      const date = new Date().toISOString().slice(0, 10);
      const filename = `wecalendar-${slug}-${date}.png`;

      const link = document.createElement("a");
      link.download = filename;
      link.href = canvas.toDataURL("image/png");
      link.click();

      setState("done");
      setTimeout(() => setState("idle"), 2000);
    } catch (err) {
      console.error("Calendar snapshot failed:", err);
      setState("idle");
    }
  }, [state, label]);

  return (
    <button
      type="button"
      onClick={() => void handleCapture()}
      aria-label="Download calendar snapshot"
      title={state === "done" ? "Saved!" : "Download snapshot"}
      disabled={state === "capturing"}
      className="pressable flex h-8 w-8 items-center justify-center"
      style={{
        borderRadius: "var(--radius-md)",
        background: "var(--surface-2)",
        boxShadow: "inset 0 0 0 0.5px var(--hairline)",
        color: state === "done" ? "var(--color-success)" : "var(--text-secondary)",
        transition: "color var(--duration-fast) var(--ease-out)",
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {state === "capturing" ? (
          <motion.svg
            key="spinner"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1, rotate: 360 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ rotate: { repeat: Infinity, duration: 0.8, ease: "linear" }, opacity: { duration: 0.15 } }}
          >
            <path d="M21 12a9 9 0 1 1-6.219-8.56" />
          </motion.svg>
        ) : state === "done" ? (
          <motion.svg
            key="check"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ type: "spring", bounce: 0.4, duration: 0.35 }}
          >
            <path d="M20 6L9 17l-5-5" />
          </motion.svg>
        ) : (
          <motion.svg
            key="camera"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            transition={{ duration: 0.15 }}
          >
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </motion.svg>
        )}
      </AnimatePresence>
    </button>
  );
}

// ─── Dark mode toggle ─────────────────────────────────────────────────────────


function ThemeToggle({ isDark, onToggle }: { isDark: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Light mode" : "Dark mode"}
      onClick={onToggle}
      className="pressable flex h-8 w-8 items-center justify-center"
      style={{
        borderRadius: "var(--radius-md)",
        background: "var(--surface-2)",
        boxShadow: "inset 0 0 0 0.5px var(--hairline)",
        color: "var(--text-secondary)",
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {isDark ? (
          <motion.svg
            key="sun"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ opacity: 0, rotate: -30, scale: 0.7 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 30, scale: 0.7 }}
            transition={{ duration: 0.2 }}
          >
            <circle cx="12" cy="12" r="5" />
            <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
          </motion.svg>
        ) : (
          <motion.svg
            key="moon"
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ opacity: 0, rotate: 30, scale: 0.7 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: -30, scale: 0.7 }}
            transition={{ duration: 0.2 }}
          >
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </motion.svg>
        )}
      </AnimatePresence>
    </button>
  );
}

// ─── Profile Menu ─────────────────────────────────────────────────────────────

const APPLE_ACCENTS = [
  { name: "Blue",     color: "#007AFF" },
  { name: "Purple",  color: "#AF52DE" },
  { name: "Pink",    color: "#FF2D55" },
  { name: "Red",     color: "#FF3B30" },
  { name: "Orange",  color: "#FF9500" },
  { name: "Yellow",  color: "#FFCC00" },
  { name: "Green",   color: "#34C759" },
  { name: "Graphite",color: "#8E8E93" },
];

const RECENT_COLORS_KEY = "wecalendar-recent-accent-colors";
const MAX_RECENT = 8;
const PRESET_COLORS = new Set(APPLE_ACCENTS.map((a) => a.color.toLowerCase()));

function loadRecentColors(): string[] {
  try {
    const stored = localStorage.getItem(RECENT_COLORS_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c))
      .filter((c) => !PRESET_COLORS.has(c.toLowerCase()))
      .slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

function ProfileMenu({
  userInitials,
  userAvatarUrl,
  accent = "#007AFF",
  onSelectAccent,
}: {
  userInitials: string;
  userAvatarUrl?: string | null;
  accent?: string;
  onSelectAccent?: (color: string) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [draftAccent, setDraftAccent] = useState(accent);
  const [hexInput, setHexInput] = useState(accent);
  const [recentColors, setRecentColors] = useState<string[]>(loadRecentColors);
  const menuRef = useRef<HTMLDivElement>(null);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const showAvatar = Boolean(userAvatarUrl && failedAvatarUrl !== userAvatarUrl);

  function pushRecentColor(color: string) {
    if (!/^#[0-9a-fA-F]{6}$/.test(color)) return;
    if (PRESET_COLORS.has(color.toLowerCase())) return;
    const next = [
      color,
      ...recentColors.filter((c) => c.toLowerCase() !== color.toLowerCase()),
    ].slice(0, MAX_RECENT);
    setRecentColors(next);
    try {
      localStorage.setItem(RECENT_COLORS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      setOpen(false);
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const draftIsPreset = PRESET_COLORS.has(draftAccent.toLowerCase());

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => {
          // Reset draft + hex input to current applied accent each time the menu opens
          if (!open) { setDraftAccent(accent); setHexInput(accent); }
          setOpen((p) => !p);
        }}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Account"
        className="pressable flex h-8 w-8 items-center justify-center overflow-hidden text-sm font-semibold"
        style={{
          borderRadius: "var(--radius-full)",
          background: "var(--accent)",
          color: "#fff",
          letterSpacing: "-0.01em",
        }}
      >
        {showAvatar ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={userAvatarUrl!}
            alt=""
            onError={() => setFailedAvatarUrl(userAvatarUrl ?? null)}
            className="h-full w-full rounded-full object-cover"
          />
        ) : (
          userInitials
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label="Account"
            className="absolute right-0 z-50 mt-2 w-52 overflow-hidden py-1"
            style={{
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-menu)",
              transformOrigin: "top right",
            }}
            initial={{ opacity: 0, scale: 0.96, y: -4, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: -4, filter: "blur(4px)" }}
            transition={{ type: "spring", bounce: 0, duration: 0.28 }}
          >
            {/* Glass backdrop */}
            <div className="glass-heavy absolute inset-0" style={{ borderRadius: "var(--radius-lg)" }} />
            <div className="relative z-10">
              {/* Accent Color picker */}
              <div className="border-b px-3.5 py-2.5" style={{ borderColor: "var(--separator)" }}>
                <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                  Accent Color
                </p>

                {/* Two-column layout: native picker swatch on left, swatches + controls on right */}
                <div className="mt-2 flex gap-2">

                  {/* Left — tall native color picker swatch. Opens OS dialog leftward, away from Apply. */}
                  <label
                    title="Open color picker"
                    className="pressable relative shrink-0 cursor-pointer overflow-hidden"
                    style={{
                      width: "28px",
                      borderRadius: "var(--radius-md)",
                      background: draftAccent,
                      boxShadow: `inset 0 0 0 0.5px rgba(0,0,0,0.18), 0 0 0 1.5px var(--border)`,
                    }}
                  >
                    <input
                      type="color"
                      value={/^#[0-9a-fA-F]{6}$/.test(draftAccent) ? draftAccent : "#000000"}
                      onChange={(e) => { setDraftAccent(e.target.value); setHexInput(e.target.value); }}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      style={{ minHeight: "100%" }}
                    />
                  </label>

                  {/* Right — presets, recent (max 8), custom hex */}
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">

                    {/* Row 1 — preset swatches */}
                    <div className="grid grid-cols-8 gap-1.5">
                      {APPLE_ACCENTS.map((item) => {
                        const isDraft = draftAccent.toLowerCase() === item.color.toLowerCase();
                        return (
                          <button
                            key={item.color}
                            type="button"
                            title={item.name}
                            onClick={() => { setDraftAccent(item.color); setHexInput(item.color); }}
                            className="pressable relative flex h-5 w-5 items-center justify-center rounded-full"
                            style={{
                              background: item.color,
                              boxShadow: isDraft ? `0 0 0 2px var(--surface), 0 0 0 3.5px ${item.color}` : "none",
                            }}
                          >
                            {isDraft && (
                              <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M2.5 6l2.5 2.5 4.5-5" />
                              </svg>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Row 2 — saved custom colors (hard cap 8) */}
                    {recentColors.length > 0 && (
                      <div className="grid grid-cols-8 gap-1.5">
                        {recentColors.map((color) => {
                          const isDraft =
                            !draftIsPreset && draftAccent.toLowerCase() === color.toLowerCase();
                          return (
                            <button
                              key={color}
                              type="button"
                              title={color}
                              onClick={() => { setDraftAccent(color); setHexInput(color); }}
                              className="pressable relative flex h-5 w-5 items-center justify-center rounded-full"
                              style={{
                                background: color,
                                boxShadow: isDraft ? `0 0 0 2px var(--surface), 0 0 0 3.5px ${color}` : "none",
                              }}
                            >
                              {isDraft && (
                                <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M2.5 6l2.5 2.5 4.5-5" />
                                </svg>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* Custom color */}
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label="Custom accent color"
                        value={hexInput}
                        onChange={(e) => {
                          let val = e.target.value;
                          if (!val.startsWith("#")) val = "#" + val;
                          setHexInput(val);
                          if (/^#[0-9a-fA-F]{6}$/.test(val)) setDraftAccent(val);
                        }}
                        onBlur={() => {
                          if (!/^#[0-9a-fA-F]{6}$/.test(hexInput)) setHexInput(draftAccent);
                        }}
                        maxLength={7}
                        spellCheck={false}
                        placeholder="#000000"
                        className="min-w-0 flex-1 font-mono text-xs outline-none"
                        style={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius-sm)",
                          color: "var(--foreground)",
                          padding: "3px 7px",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onSelectAccent?.(draftAccent);
                          pushRecentColor(draftAccent);
                          setOpen(false);
                        }}
                        disabled={draftAccent.toLowerCase() === accent.toLowerCase()}
                        className="pressable shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold disabled:opacity-40"
                        style={{
                          background: "var(--accent)",
                          color: "#fff",
                          letterSpacing: "-0.004em",
                        }}
                      >
                        Apply
                      </button>
                    </div>

                  </div>
                </div>
              </div>

              <Link
                href="/profile"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-sm font-medium transition-colors hover:bg-[var(--accent-muted)]"
                style={{ color: "var(--foreground)", letterSpacing: "-0.004em" }}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 opacity-70" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.09a2 2 0 0 1 1 1.74v.5a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.09a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                Settings
              </Link>
              <div style={{ height: "1px", background: "var(--separator)", margin: "0.25rem 0.75rem" }} />
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleSignOut()}
                disabled={signingOut}
                className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm font-medium disabled:opacity-50 transition-colors hover:bg-[var(--accent-muted)]"
                style={{ color: "var(--color-danger)", letterSpacing: "-0.004em", cursor: "pointer" }}
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 opacity-70" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Notification Bell ────────────────────────────────────────────────────────

function NotificationBell({
  notifications = [],
  onSelectNotification,
  onMarkAllRead,
  onClearAll,
  onDismiss,
}: {
  notifications?: readonly AppNotification[];
  onSelectNotification?: (notification: AppNotification) => void;
  onMarkAllRead?: () => void;
  onClearAll?: () => void;
  onDismiss?: (notificationId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const unreadCount = countUnreadNotifications(notifications);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!popoverRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function categoryBadgeColor(category: AppNotification["category"]): string {
    switch (category) {
      case "events":
        return "var(--accent)";
      case "invites":
        return "#10b981";
      case "lists":
        return "#8b5cf6";
      case "nudges":
        return "#f59e0b";
    }
  }

  return (
    <div ref={popoverRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={
          unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"
        }
        aria-expanded={open}
        title="Notifications"
        className="pressable relative flex h-8 w-8 items-center justify-center"
        style={{
          borderRadius: "var(--radius-md)",
          background: "var(--surface-2)",
          boxShadow: "inset 0 0 0 0.5px var(--hairline)",
          color: open ? "var(--accent)" : "var(--text-secondary)",
        }}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span
            className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold text-white"
            style={{ background: "var(--accent)" }}
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Notifications"
            className="absolute right-0 z-50 mt-2 w-80 overflow-hidden"
            style={{
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-menu)",
              transformOrigin: "top right",
            }}
            initial={{ opacity: 0, scale: 0.96, y: -4, filter: "blur(4px)" }}
            animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, scale: 0.96, y: -4, filter: "blur(4px)" }}
            transition={{ type: "spring", bounce: 0, duration: 0.28 }}
          >
            <div className="glass-heavy absolute inset-0" style={{ borderRadius: "var(--radius-lg)" }} />
            <div className="relative z-10 flex max-h-96 flex-col">
              <div
                className="flex items-center justify-between border-b px-3.5 py-2.5"
                style={{ borderColor: "var(--separator)" }}
              >
                <span className="text-xs font-semibold" style={{ color: "var(--foreground)" }}>
                  Notifications
                </span>
                <div className="flex items-center gap-2.5">
                  {unreadCount > 0 && onMarkAllRead && (
                    <button
                      type="button"
                      onClick={onMarkAllRead}
                      className="cursor-pointer text-[11px] font-semibold"
                      style={{ color: "var(--accent)" }}
                    >
                      Mark all read
                    </button>
                  )}
                  {notifications.length > 0 && onClearAll && (
                    <button
                      type="button"
                      onClick={onClearAll}
                      className="cursor-pointer text-[11px] font-medium"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>
                    You&apos;re all caught up
                  </p>
                </div>
              ) : (
                <div className="divide-y overflow-y-auto" style={{ borderColor: "var(--separator)" }}>
                  {notifications.map((n) => {
                    const unread = !n.read_at;
                    return (
                      <div
                        key={n.id}
                        className="group flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--accent-muted)]"
                        style={{
                          background: unread
                            ? "color-mix(in srgb, var(--accent) 6%, transparent)"
                            : "transparent",
                        }}
                      >
                        <span
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                          style={{
                            background: unread ? categoryBadgeColor(n.category) : "transparent",
                            border: unread ? "none" : "1px solid var(--border)",
                          }}
                          aria-hidden
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onSelectNotification?.(n);
                            setOpen(false);
                          }}
                          className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 text-left"
                        >
                          <span
                            className={`text-xs leading-snug ${unread ? "font-semibold" : "font-medium"}`}
                            style={{ color: "var(--foreground)" }}
                          >
                            {n.title}
                          </span>
                          <span
                            className="flex items-center gap-1.5 text-[11px]"
                            style={{ color: "var(--text-muted)" }}
                          >
                            {n.body && <span className="truncate">{n.body}</span>}
                            {n.body && <span>·</span>}
                            <span className="shrink-0">
                              {formatNotificationRelativeTime(n.created_at)}
                            </span>
                          </span>
                        </button>
                        {onDismiss && (
                          <button
                            type="button"
                            onClick={() => onDismiss(n.id)}
                            aria-label="Dismiss notification"
                            className="mt-0.5 shrink-0 cursor-pointer rounded p-0.5 opacity-60 transition-opacity hover:opacity-100"
                            style={{ color: "var(--text-muted)" }}
                          >
                            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                              <path d="M4 4l8 8M12 4l-8 8" />
                            </svg>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Navbar ───────────────────────────────────────────────────────────────────

export type NavbarProps = {
  monthLabel: string;
  calendarMode: CalendarMode;
  screenView: ScreenView;
  sidebarOpen: boolean;
  searchQuery: string;
  userInitials: string;
  userAvatarUrl?: string | null;
  isDark: boolean;
  accent?: string;
  eventViewerOpen?: boolean;
  isTodayDisabled?: boolean;
  onToggleSidebar: () => void;
  onToday: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCalendarModeChange: (mode: CalendarMode) => void;
  onScreenViewChange: (view: ScreenView) => void;
  onSearchChange: (query: string) => void;
  onToggleTheme: () => void;
  onSelectAccent?: (color: string) => void;
  onToggleEventViewer?: () => void;
  onCreateEvent?: () => void;
  canCreateEvent?: boolean;
  conflictAlert?: ReactNode;
  notifications?: readonly AppNotification[];
  onSelectNotification?: (notification: AppNotification) => void;
  onMarkAllNotificationsRead?: () => void;
  onClearNotifications?: () => void;
  onDismissNotification?: (notificationId: string) => void;
};

export function Navbar({
  monthLabel,
  calendarMode,
  screenView,
  sidebarOpen,
  searchQuery,
  userInitials,
  userAvatarUrl,
  isDark,
  accent,
  eventViewerOpen,
  isTodayDisabled,
  onToggleSidebar,
  onToday,
  onPrev,
  onNext,
  onCalendarModeChange,
  onScreenViewChange,
  onSearchChange,
  onToggleTheme,
  onSelectAccent,
  onToggleEventViewer,
  onCreateEvent,
  canCreateEvent = false,
  conflictAlert,
  notifications = [],
  onSelectNotification,
  onMarkAllNotificationsRead,
  onClearNotifications,
  onDismissNotification,
}: NavbarProps) {
  return (
    <header
      className="glass relative z-30 flex h-14 shrink-0 items-center gap-3 px-3 sm:px-4"
      style={{
        borderBottom: "none",
        borderRadius: 0,
        boxShadow: "inset 0 -0.5px 0 var(--separator)",
      }}
    >
      {/* Left: hamburger + logo */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
          aria-expanded={sidebarOpen}
          className="pressable flex h-8 w-8 items-center justify-center"
          style={{
            borderRadius: "var(--radius-md)",
            background: "var(--surface-2)",
            boxShadow: "inset 0 0 0 0.5px var(--hairline)",
            color: "var(--foreground)",
          }}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onScreenViewChange("calendar")}
            aria-label="Go to calendar"
            className="pressable flex h-[30px] w-[30px] items-center justify-center text-sm font-bold text-white"
            style={{
              borderRadius: "var(--radius-sm)",
              background: "var(--accent)",
              letterSpacing: "-0.01em",
            }}
          >
            W
          </button>
          <span
            className="hidden text-base font-semibold tracking-tight sm:inline"
            style={{ color: "var(--foreground)", letterSpacing: "-0.018em" }}
          >
            WeCalendar
          </span>
        </div>
      </div>

      {/* Center: context controls */}
      <div className="flex flex-1 items-center gap-2 pl-2">
        {screenView === "calendar" ? (
          <>
            <button
              type="button"
              onClick={onToday}
              disabled={isTodayDisabled}
              className="pressable px-3 py-1.5 text-sm font-medium"
              style={{
                borderRadius: "var(--radius-full)",
                background: "var(--surface-2)",
                boxShadow: "inset 0 0 0 0.5px var(--hairline)",
                color: "var(--foreground)",
                letterSpacing: "-0.004em",
                opacity: isTodayDisabled ? 0.4 : 1,
                cursor: isTodayDisabled ? "default" : "pointer",
              }}
            >
              Today
            </button>

            <div className="flex items-center gap-0.5">
              {[
                { onClick: onPrev, label: "Previous", path: "M15 6l-6 6 6 6" },
                { onClick: onNext, label: "Next",     path: "M9 6l6 6-6 6"  },
              ].map(({ onClick, label, path }) => (
                <button
                  key={label}
                  type="button"
                  onClick={onClick}
                  aria-label={label}
                  className="pressable flex h-8 w-8 items-center justify-center"
                  style={{ borderRadius: "var(--radius-md)", color: "var(--text-secondary)" }}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d={path} />
                  </svg>
                </button>
              ))}
            </div>

            <h1
              className="truncate font-semibold"
              style={{ fontSize: "1.0625rem", letterSpacing: "-0.012em", color: "var(--foreground)" }}
            >
              {monthLabel}
            </h1>
          </>
        ) : (
          <h1
            className="truncate font-semibold"
            style={{ fontSize: "1.0625rem", letterSpacing: "-0.012em", color: "var(--foreground)" }}
          >
            {screenView === "notes" ? "Notes" : screenView === "lists" ? "Lists" : "Map"}
          </h1>
        )}
      </div>

      {/* Right: create + search + mode picker + view switcher + theme toggle + avatar */}
      <div className="flex items-center gap-2">
        {conflictAlert}
        {onCreateEvent && (
          <button
            type="button"
            onClick={onCreateEvent}
            disabled={!canCreateEvent}
            aria-label="Create event"
            title={canCreateEvent ? "Create event" : "Join or create a calendar first"}
            className="pressable flex h-8 w-8 items-center justify-center text-white disabled:cursor-not-allowed disabled:opacity-40"
            style={{
              borderRadius: "var(--radius-md)",
              background: "var(--accent)",
              boxShadow: "0 2px 8px var(--accent-muted)",
            }}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        )}

        {/* Search */}
        <div
          className="hidden items-center gap-2 sm:flex"
          style={{
            borderRadius: "var(--radius-full)",
            background: "var(--surface-2)",
            boxShadow: "inset 0 0 0 0.5px var(--hairline)",
            padding: "0 12px",
          }}
          onFocusCapture={(e) => {
            (e.currentTarget as HTMLElement).style.boxShadow =
              "inset 0 0 0 0.5px var(--accent), 0 0 0 3px var(--accent-muted)";
          }}
          onBlurCapture={(e) => {
            (e.currentTarget as HTMLElement).style.boxShadow = "inset 0 0 0 0.5px var(--hairline)";
          }}
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--text-muted)" }}>
            <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            id="app-search"
            name="app-search"
            type="search"
            placeholder={
              screenView === "notes"
                ? "Search notes…"
                : screenView === "lists"
                  ? "Search lists…"
                  : "Search events…"
            }
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-8 w-36 bg-transparent text-sm outline-none focus:outline-none focus:ring-0 lg:w-48 [&::-webkit-search-cancel-button]:hidden"
            style={{ color: "var(--foreground)", letterSpacing: "-0.004em", outline: "none", boxShadow: "none" }}
            aria-label={
              screenView === "notes"
                ? "Search notes"
                : screenView === "lists"
                  ? "Search lists"
                  : "Search events"
            }
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
              className="pressable"
              style={{ color: "var(--text-muted)", lineHeight: 1 }}
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {screenView === "calendar" && (
          <ViewModePicker
            calendarMode={calendarMode}
            onCalendarModeChange={onCalendarModeChange}
          />
        )}

        <ScreenSwitcher
          screenView={screenView}
          onScreenViewChange={onScreenViewChange}
          eventViewerOpen={eventViewerOpen}
          onToggleEventViewer={onToggleEventViewer}
        />

        <ThemeToggle isDark={isDark} onToggle={onToggleTheme} />

        <SnapshotButton label={monthLabel} />

        <NotificationBell
          notifications={notifications}
          onSelectNotification={onSelectNotification}
          onMarkAllRead={onMarkAllNotificationsRead}
          onClearAll={onClearNotifications}
          onDismiss={onDismissNotification}
        />

        <ProfileMenu
          userInitials={userInitials}
          userAvatarUrl={userAvatarUrl}
          accent={accent}
          onSelectAccent={onSelectAccent}
        />
      </div>
    </header>
  );
}
