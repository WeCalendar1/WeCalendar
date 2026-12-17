# WeCalendar schema

Versioned SQL lives in `supabase/migrations/`. Never edit a migration that has already been applied to hosted Supabase — always add a new timestamped migration file.

## Apply migrations

### Option A — Supabase CLI (recommended)

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Project ref is the subdomain in your URL: `https://<project-ref>.supabase.co`.

### Option B — Supabase Dashboard

Run the files in `supabase/migrations/` in chronological timestamp order inside **SQL Editor**.

## Tables

| Table | Purpose |
| --- | --- |
| `profiles` | App user profile (1:1 with `auth.users`), avatar URL, theme & notification preferences |
| `groups` | Shared workspace + invite code |
| `group_members` | User ↔ group membership (`owner` / `member`) |
| `events` | Calendar events for a group (supports recurrence series, `place_id`, external sync metadata) |
| `event_rsvps` | Per-user attendance status (`going` / `maybe` / `declined`) for events |
| `tags` / `event_tags` | Workspace color tags and event ↔ tag join table |
| `lists` / `list_items` | Collaborative list modules (grocery, todo, wishlist) and checkable items |
| `note_folders` / `notes` | Personal and workspace rich-text notes with folder colors, trash (`deleted_at`), and event/place links |
| `places` | Shared workspace map pins (`favorite` / `want_to_go`) |
| `notifications` | Recipient-scoped in-app notifications (events, invites, notes/lists, nudges) |
| `calendar_syncs` | External `.ics` feed subscriptions and import records per user/group |

```
auth.users
    └── profiles
            ├── groups (created_by)
            │     ├── group_members
            │     ├── events ── event_rsvps, event_tags
            │     ├── tags
            │     ├── places
            │     ├── lists ── list_items
            │     ├── note_folders ── notes
            │     └── calendar_syncs
            └── notifications (recipient_id)
```

## RPCs (use these from the app)

| Function | What it does |
| --- | --- |
| `create_group(p_name)` | Creates a group, generates invite code, adds caller as `owner` |
| `join_group_by_invite(p_invite_code)` | Adds caller as `member` |
| `leave_group(p_group_id)` | Leaves a workspace, transferring ownership if needed or deleting an empty solo group |
| `leave_all_groups()` | Leaves all workspaces for the caller safely |
| `delete_own_account()` | Deletes caller's account/profile/private data while preserving multi-member shared workspaces |
| `send_availability_nudge(p_group_id, p_event_id, p_message)` | Sends an availability nudge notification to workspace members (rate-limited) |
| `unsync_my_calendars(p_group_id)` | Disconnects caller's synced external calendars and cleans up imported events |

Do **not** insert into `groups` / `group_members` / `notifications` directly from the client — use the RPCs and DB triggers so RLS stays consistent.

## Security

- RLS is enabled on all public tables
- Members only see data for groups they belong to; `notifications` is recipient-only (no client inserts)
- Account/group lifecycle and membership checks run as `security definer` helpers scoped to `auth.uid()`
- New signups automatically get a `profiles` row via trigger on `auth.users`
- Avatars are stored in the `avatars` storage bucket

## TypeScript types

Hand-maintained types live in `src/types/database.ts`.

After schema changes, either update that file or regenerate:

```bash
npx supabase gen types typescript --project-id <project-ref> > src/types/database.ts
```
