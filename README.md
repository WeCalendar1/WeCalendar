# WeCalendar

A shared calendar and notes app focused on customizability and collaboration. WeCalendar gives groups a single, easy-to-view canvas for events, reminders, and flexible modules like grocery lists, to-dos, and wishlists.

## Problem

Scheduling and coordination often live across texts, screenshots, and scattered notes. WeCalendar centralizes that information so collaborators can see everyone’s schedule in one place, spot conflicts and gaps in time, and keep shared lists and reminders in sync.

## Scope

A responsive web app for desktop and mobile browsers, including:

- Secure user authentication
- Real-time sync for shared calendars
- Basic scheduling conflict detection
- Interactive collaborative modules (grocery lists, to-dos, wishlists)

## Getting started

### Prerequisites

- Node.js 20+
- A [Supabase](https://supabase.com) project (free tier is fine)

### Setup

```bash
npm install
cp .env.example .env.local
```

Fill in `.env.local` with your Supabase project URL and anon key (Project Settings → API).

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start local development server |
| `npm run build` | Production build (`next build --webpack`) |
| `npm run start` | Run production build |
| `npm run lint` | Run ESLint |
| `npm test` | Run Vitest unit tests |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:coverage` | Run Vitest with V8 coverage |

## Architecture

| Layer | Choice | Role |
| --- | --- | --- |
| Frontend / UI | Next.js (App Router) | App UI, deployed on Vercel |
| Backend / Real-time | Supabase | Auth, database, row-level security, WebSocket updates |
| Object storage | AWS S3 (later) | Image uploads (wishlist items, event flyers) |

**Hosting:** Vercel for the web app initially; Supabase for accounts and data; AWS for media storage when needed.

### Data model (high level)

- **Users** — ID, display name, theme preferences
- **Groups / pairs** — relational links between user IDs for shared access
- **Events** — timestamp, description, group ID, conflict flags
- **Lists** — group ID, item state (checked/unchecked), category (grocery, wishlist, etc.)

Full schema, RLS notes, and how to apply migrations: [docs/schema.md](docs/schema.md).

### Apply database schema

Apply all migrations under `supabase/migrations/` with the Supabase CLI:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

See [docs/schema.md](docs/schema.md) for the full table list, RPCs, and SQL Editor instructions.

### Authentication (account creation)

1. In Supabase go to **Authentication → Providers** and enable **Email**
2. For local testing, under **Authentication → Providers → Email**, you can turn **off** “Confirm email” so signup signs you in immediately
3. Under **Authentication → URL Configuration**, add:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/auth/callback`
4. Open `/login`, create an account, then confirm a `profiles` row appears in **Table Editor**

Protected routes redirect to `/login` when signed out.

## Project structure

```
src/
  app/                 # Next.js App Router pages & API routes (/login, /profile, /api/*)
  components/          # Calendar, Notes, Map, Notifications, Workspace & Sidebar UI
  lib/                 # Domain helpers (calendar, events, rsvps, notes, places, notifications, calendarSync) & Supabase clients
  types/database.ts    # Database TypeScript types
  proxy.ts             # Session refresh & route protection for Supabase auth
supabase/
  migrations/          # Versioned SQL schema & RPC migrations
docs/
  CONTEXT.md           # Current project status & notes
  schema.md            # Schema, tables & RPC guide
  superpowers/         # Design specs & implementation plans
```

## Main features

- **Secure authentication & shared workspaces** — Sign in, manage profile/avatar/password, and create or join shared calendars via invite codes
- **Unified calendar canvas** — Day, Week, Month, and Year views with multi-day spans, recurring series, color tags, conflict warnings, screenshots, and customizable week start / default view
- **Event RSVPs** — Going / Maybe / Declined attendance tracking with live group tallies and optional declined-event hiding
- **Shared & private notes** — Rich-text notes (Tiptap) with folders, colors, trash/restore, and event/place linking
- **Shared Map** — Workspace pins (Favorites, Want to go, Events), live location marker, Esri place autocomplete & reverse geocoding, and place photos
- **In-app notifications & nudges** — Realtime notification bell, persisted per-category notification preferences, and availability nudges
- **External calendar sync** — Subscribe to `.ics` / `webcal://` feeds, import `.ics` files, export workspace `.ics`, and one-click unsync
- **Collaborative lists** — Side-by-side multi-card board for Grocery, To-do, Wishlist, and Custom lists with rapid inline item entry, checkoffs, reordering, search, and realtime sync

## Optional features

- Deep UI customizability (templates, palettes, themes)
- Bi-directional sync with Google Calendar or Outlook
- Expense splitting module

## Tech stack

- **Frontend:** Next.js + TypeScript + Tailwind CSS + Vercel
- **Backend & auth:** Supabase (RLS + real-time)
- **Storage:** Amazon S3 (planned)
