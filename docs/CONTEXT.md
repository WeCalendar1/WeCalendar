# WeCalendar — project context

Short status doc for teammates and future sessions. Last updated: Dec 2026.

## What this app is

Shared calendar, notes, and places map for small groups (couples, roommates, etc.). Users join a **shared workspace** via invite code and collaborate in real time.

## Stack

| Layer | Choice |
| --- | --- |
| Frontend | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 |
| Rich text / Map / Motion | Tiptap, Leaflet, Framer Motion |
| Auth / DB / Realtime / Storage | Supabase (RLS, RPCs, Realtime, `avatars` bucket) |
| Testing | Vitest (`npm test`) |
| Hosting | Vercel |

Env (local only, never commit):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (prefer legacy `eyJ...` anon JWT)

## What’s done

- **Auth & account lifecycle:** `/login`, `/auth/callback`, `/profile` (avatar upload, password strength + re-auth verification, JSON data export, leave group / leave all groups, and safe self-delete preserving shared workspaces).
- **Calendar & scheduling:** Day / Week / Month / Year views, interactive `MiniCalendar`, reactive calendar preferences (`defaultView`, `weekStartsOnMonday`, `hidePastConflicts`, `showDeclinedEvents`, `confirmDeleteOthers`, `creatorColorAccent`), multi-day spans, recurring event series, DB-backed color tags, overlap warnings, and calendar screenshots.
- **Event RSVPs:** `event_rsvps` table + realtime sync, Going / Maybe / Declined controls, group tally, and dimmed/hidden declined rendering.
- **Notes:** Rich-text notes (Tiptap) with folders, folder colors, soft-delete trash, and links to events and map places.
- **Collaborative lists:** Side-by-side multi-card board (`Lists` tab) for Grocery, To-do, Wishlist, and Custom lists with starter templates, rapid inline adding, inline editing, up/down reordering, collapsible completed items, realtime sync, and notification deep-links.
- **Map:** Leaflet map with shared workspace pins, live "you are here" location tracking, Esri autocomplete & reverse geocoding, Wikipedia place photos on zoom/selection, and event/note linking.
- **Notifications & nudges:** Realtime `notifications` bell inbox, persisted per-category notification preferences on `profiles`, DB triggers for events/invites/notes/lists, and availability nudges (`send_availability_nudge`).
- **External calendar sync:** RFC 5545 `.ics` / `webcal://` feed subscription (SSRF-hardened DNS-pinned fetch route), `.ics` file import/export, and `unsync_my_calendars`.

## Key paths

```
src/app/login/               Auth UI
src/app/profile/             Profile, preferences, notifications, .ics sync, danger zone
src/app/auth/callback/       OAuth/email code exchange
src/app/api/calendar-sync/   Authenticated SSRF-hardened .ics fetch route
src/app/api/places/search/   Server-side Nominatim place search fallback
src/components/AppShell/     Main app state (user, groups, events, rsvps, notes, places, notifications)
src/components/Calendar/     Month, Week, Day, Year views & TimeGrid
src/components/Notes/        Rich-text notes, folders & trash
src/components/Lists/        Side-by-side multi-card collaborative lists board
src/components/Map/          Leaflet map, search & place details
src/components/Navbar/       Navigation, view controls, notifications bell & profile menu
src/components/Sidebar/      MiniCalendar, workspace switcher & tag filters
src/lib/                     Pure domain logic + unit tests + Supabase clients
src/types/database.ts        DB TypeScript types
supabase/migrations/         Versioned SQL schema & RPC migrations
docs/schema.md               Schema & migration apply guide
docs/superpowers/            Design specs & implementation plans
```

## Supabase Auth checklist (local)

1. Authentication → Providers → Email enabled
2. For local testing: Confirm email **off** (optional but easier)
3. URL config: Site URL `http://localhost:3000`, redirect `http://localhost:3000/auth/callback`

## Remaining / next ideas

- **Hosted migration verification:** Ensure `20261107013000_notifications_and_nudges.sql`, `20261107210000_places_hardening.sql`, and `20261109160000_calendar_syncs_grants.sql` are pushed to hosted Supabase.
- **Optional stretch:** `.ics` `RRULE`/`DURATION` expansion or private feeds, bi-directional Google/Outlook OAuth sync, media/image attachments, expense splitting.

## Branch note

Primary work happens on `dev`, merged to `main` via PR. Prefer `git pull` before `git push` if remote moved. Never edit an already-applied migration in `supabase/migrations/` — always add a new timestamped migration.
