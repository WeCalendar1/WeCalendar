# Collaborative Lists UI — Design Spec

- **Date:** 2026-12-17
- **Status:** Draft (pending approval)
- **Scope:** Dedicated multi-card Collaborative Lists screen backed by existing `public.lists` and `public.list_items` tables

## 1. Intent & Why

WeCalendar's database already ships `public.lists` (`grocery`, `todo`, `wishlist`, `custom`), `public.list_items` (checkable, ordered items), RLS policies, Supabase Realtime publication, JSON account export, and notification triggers, yet no UI exists to view or edit them.

Because **Notes** already serves as a focused, single-document checklist experience, **Lists** fills the complementary role: a **side-by-side multi-card board** where household or group members can glance across Grocery, To-do, Wishlist, and Custom lists at once, rapidly add items inline, and check items off in real time.

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Dedicated `Lists` screen in the navbar** (`Calendar · Notes · Lists · Map`), integrated with the navbar search input (`listsSearchQuery`) and `"lists"` notification deep-linking (`category === "lists"` with `note_id === null` switches to `screenView = "lists"` and the notification's workspace).
2. **Side-by-side multi-card board** (`1` column on mobile, `2` on tablet, `3` on desktop) showing active workspace lists with category filter pills (`All`, `Grocery`, `To-do`, `Wishlist`, `Custom`) and `+ New list` creation.
3. **Fast daily interactions on every card:**
   - Inline quick-add input (`Enter` appends an item with optimistic UI and rollback on failure).
   - One-tap checkbox toggle (`is_checked`) with optimistic UI.
   - Checked items sink into a collapsible **Completed (N)** section at the bottom of the card with a one-click **Clear completed** action.
   - Inline edit for both list titles and item text, category change on a list, up/down item reordering (`sort_order`), delete item, and delete list (honoring `prefs.confirmDeleteOthers` when deleting a list created by another member, plus confirmation when a list still has items).
4. **Zero-group and empty-workspace onboarding:**
   - When the user has no workspace (`!groupId`), render the same "Join a workspace to use Lists" + "Create or join workspace" CTA pattern used in `NotesApp` and `MapApp`.
   - When the workspace has zero lists, offer one-click starter templates (`Grocery`, `To-do`, `Wishlist`) alongside creating a custom list.
5. **Realtime collaborative sync** across accounts via Supabase Realtime subscriptions on `public.lists` and `public.list_items`, scoped to the active workspace.
6. **Zero new SQL migrations** and **zero new npm dependencies**.

### Non-Goals
- Subtasks, due dates, item assignees, item prices, or image attachments (no schema changes).
- Private/personal lists (existing `public.lists` RLS is workspace-scoped via `group_id`).
- Soft-delete trash for lists or items (lists/items delete immediately as designed in `init_schema.sql`).
- Drag-and-drop card reordering across the board (lists are ordered deterministically; item reordering uses accessible up/down controls that persist `sort_order`).

### Anti-Goals
- **Do not duplicate Notes' two-pane document editor** — keep cards compact, scannable, and immediately editable inline.
- **Do not add client-side inserts into `public.notifications`** — rely solely on the existing Postgres triggers (`lists_notify_insert` / `list_items_notify_insert`).
- **Do not bloat `Sidebar.tsx`** — keep all Lists filtering and management inside `ListsApp` (matching `MapApp`).

## 3. Constraints

- **Existing schema (`supabase/migrations/20260730120000_init_schema.sql`, `20260818160000_lists_realtime.sql`, `20261104210000_account_and_group_lifecycle.sql`):**
  - `public.lists`: `id`, `group_id`, `name`, `category` (`'grocery' | 'todo' | 'wishlist' | 'custom'`), `created_by` (nullable after user deletion), `created_at`, `updated_at`.
  - `public.list_items`: `id`, `list_id` (`on delete cascade`), `content`, `is_checked` (`boolean default false`), `sort_order` (`integer default 0`), `created_by` (nullable), `created_at`, `updated_at`.
  - RLS allows any member of `group_id` to `select`, `insert` (with `created_by = auth.uid()`), `update`, and `delete` lists and list items.
  - Realtime: `lists` and `list_items` are both in `supabase_realtime`, but neither sets `REPLICA IDENTITY FULL`. On `DELETE` payloads, `payload.old` only reliably carries `{ id }`. Therefore, realtime handlers must reload the active workspace's lists/items (or reconcile safely on `lists` & `list_items` changes) rather than relying on `payload.old.group_id` or `payload.old.list_id` for deletes.
- **Notifications (`supabase/migrations/20261107013000_notifications_and_nudges.sql`):**
  - `notify_on_list_activity()` creates notifications with `category = 'lists'`, `group_id = v_group_id`, `event_id = null`, `note_id = null`.
  - `resolveNotificationNavigation` in `src/lib/notifications.ts` currently returns `screenView: "calendar"` when both `note_id` and `event_id` are null. Extending `NotificationNavigationTarget["screenView"]` to include `"lists"` and routing `notification.category === "lists" && !notification.note_id` to `"lists"` requires passing `category` in `resolveNotificationNavigation`'s input type (keeping backwards compatibility with existing callers/tests).
- **React 19 + ESLint (`react-hooks/refs`, `react-hooks/set-state-in-effect`):**
  - Never mutate refs during render and never call `setState` synchronously inside `useEffect`.

## 4. Approaches Considered

1. **Dedicated `Lists` screen with side-by-side multi-card board *(Selected)***
   - Adds `"lists"` to `ScreenView`, a 4th icon in `Navbar`'s `ScreenSwitcher`, and a self-contained `src/components/Lists/ListsApp.tsx` + pure domain helpers `src/lib/lists.ts`.
   - **Why chosen:** Matches the `MapApp` / `NotesApp` shell pattern, gives full viewport width for glancing across multiple lists simultaneously (complementing Notes' single-document focus), works cleanly on mobile, and supports direct notification navigation.
2. **Right-hand side panel beside Calendar *(Rejected)***
   - Would let users view calendar + list together, but competes with `EventViewerPanel`, squeezes the calendar grid on narrow screens, and becomes cramped when managing 4+ lists across categories.
3. **Section inside the `Notes` screen *(Rejected)***
   - Would keep 3 navbar icons, but mixes quick structured checklists into rich-text documents and further grows `Sidebar.tsx` (`945` lines).

## 5. Detailed Design

### 5.1 Pure Domain Module (`src/lib/lists.ts` + `src/lib/lists.test.ts`)
Keep all deterministic list logic pure and unit-tested:
- Types & metadata:
  - `SharedList = Tables<"lists">`, `ListItem = Tables<"list_items">`, `ListCategory = SharedList["category"]`.
  - `LIST_CATEGORIES = ["grocery", "todo", "wishlist", "custom"] as const`.
  - `LIST_CATEGORY_META`: label, badge color token/hex, and starter template defaults (`Grocery`, `To-do`, `Wishlist`).
  - `ListFilter = "all" | ListCategory`.
- Pure helpers:
  - `isListCategory(value: string): value is ListCategory`
  - `sortLists(lists: readonly SharedList[]): SharedList[]` — deterministic order: `created_at` ascending (stable board layout so cards don't jump around when items are checked), falling back to `id`.
  - `sortListItems(items: readonly ListItem[]): ListItem[]` — sort by `sort_order` ascending, then `created_at` ascending, then `id`.
  - `partitionListItems(items: readonly ListItem[]): { active: ListItem[]; completed: ListItem[] }` — splits sorted items into unchecked (`active`) and checked (`completed`).
  - `nextSortOrder(items: readonly Pick<ListItem, "sort_order">[]): number` — returns `max(sort_order) + 10` (or `0` if empty), leaving spacing and avoiding collisions.
  - `computeReorderedItems(items: readonly ListItem[], itemId: string, direction: "up" | "down"): { nextItems: ListItem[]; updates: Array<{ id: string; sort_order: number }> } | null` — swaps an active item with its neighbor within the active list, re-indexing clean sequential `sort_order` values (`0, 10, 20, ...`) for the affected items and returning the minimal DB updates needed (returns `null` if out of bounds).
  - `filterLists(lists: readonly SharedList[], itemsByListId: ReadonlyMap<string, readonly ListItem[]>, filter: ListFilter, searchQuery: string): SharedList[]` — filters by category and case-insensitive substring match against list `name` OR any item's `content`.
  - `listProgress(items: readonly Pick<ListItem, "is_checked">[]): { checked: number; total: number }`.
  - `groupItemsByListId(items: readonly ListItem[]): Map<string, ListItem[]>` — groups and sorts items by `list_id`.

### 5.2 Navigation & Notifications Integration
- **`src/lib/calendar.ts`:**
  - Extend `ScreenView` to `"calendar" | "notes" | "lists" | "map"`.
- **`src/lib/notifications.ts` + `src/lib/notifications.test.ts`:**
  - Extend `NotificationNavigationTarget["screenView"]` to `"calendar" | "notes" | "lists"`.
  - Update `resolveNotificationNavigation` to accept optional `category?: AppNotification["category"]` on the notification pick (`Pick<AppNotification, "group_id" | "event_id" | "note_id"> & { category?: AppNotification["category"] }`) so existing unit tests stay compatible while real `AppNotification` rows with `category === "lists"` and `!notification.note_id` return `screenView: "lists"`.
- **`src/components/Navbar/Navbar.tsx`:**
  - Add a **Lists** item (checklist icon) to `SCREENS` between `Notes` and `Map`.
  - Update non-calendar header title (`screenView === "notes" ? "Notes" : screenView === "lists" ? "Lists" : "Map"`).
  - Update search input placeholder and `aria-label` (`"Search lists…"` / `"Search lists"` when `screenView === "lists"`).
- **`src/components/AppShell/AppShell.tsx`:**
  - Add state: `lists: SharedList[]`, `listItems: ListItem[]`, `listsSearchQuery: string`, and request-sequence ref `listsLoadSeqRef` to guard against stale workspace fetches.
  - Wire `Navbar` `searchQuery` / `onSearchChange` for `screenView === "lists"`.
  - Wire `handleSelectNotification` to switch to `screenView = "lists"` (and clear `listsSearchQuery`) when `nav.screenView === "lists"`.
  - Load `lists` (by `group_id = activeGroupId`) and `list_items` (by `list_id in listIds`, short-circuiting to `[]` if no lists exist) whenever `activeGroupId` changes.
  - Subscribe to Supabase Realtime on a workspace channel listening to `postgres_changes` for `public.lists` (filtered `group_id=eq.${activeGroupId}` for `INSERT`/`UPDATE`, plus unfiltered `DELETE` since `REPLICA IDENTITY` is default) and `public.list_items` (`*` events, triggering a debounced or sequenced reload when the changed row's `list_id` belongs to `listsRef.current` or on `DELETE` when `old.id` is in `listItemsRef.current`).
  - Pass CRUD handlers with optimistic state updates + error rollback to `<ListsApp />`:
    - `onCreateList(name, category)`
    - `onUpdateList(listId, patch: { name?: string; category?: ListCategory })`
    - `onDeleteList(listId)`
    - `onAddItem(listId, content)`
    - `onToggleItem(itemId, isChecked)`
    - `onUpdateItemContent(itemId, content)`
    - `onReorderItem(listId, itemId, direction)`
    - `onDeleteItem(itemId)`
    - `onClearCompleted(listId)`

### 5.3 Multi-Card Board UI (`src/components/Lists/ListsApp.tsx`, `ListCard.tsx`, `index.ts`)
- **Visual language:** Uses existing CSS variables (`--surface`, `--surface-2`, `--border`, `--separator`, `--hairline`, `--accent`, `--radius-xl`, `--shadow-sm`, `.segmented`, `.segmented-item`, `.pressable`) matching `MapApp` and `NotesApp`.
- **Board chrome (`ListsApp.tsx`):**
  - Outer container matches `MapApp` (`flex min-h-0 flex-1 flex-col overflow-hidden p-3 sm:p-4`).
  - Top bar:
    - Segmented category filter (`All`, `Grocery`, `To-do`, `Wishlist`, `Custom`) with per-category list counts when non-zero.
    - `+ New list` button that toggles a compact inline creation strip (list name input + category pills + Create/Cancel, submit on `Enter`, dismiss on `Escape`).
  - Error banner when any Supabase mutation fails (dismissible).
  - **Zero-workspace state:** Centered card with `"Join a workspace to use Lists"` and `"Create or join workspace"` button calling `onOpenWorkspaceModal`.
  - **Empty-workspace state (0 lists):** Friendly empty state with 3 one-click starter cards (`+ Grocery list`, `+ To-do list`, `+ Wishlist`) plus `+ Custom list`.
  - **No-search-results state:** Shown when lists exist but current category filter or `searchQuery` matches none, with a `"Clear filters"` action.
  - **Board grid:** Responsive multi-column layout (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start`) inside a scrollable region (`min-h-0 flex-1 overflow-y-auto p-4`), so cards sit naturally side by side without stretching short cards to match tall ones.
- **Individual card (`ListCard.tsx`):**
  - **Header:**
    - Category color dot + inline-editable list title (click title to edit, `Enter` or blur saves, `Escape` cancels).
    - Progress pill (`checked/total`, e.g. `2/5`, turns green when all items checked and `total > 0`).
    - Compact category selector (`<select>` styled cleanly) and Delete button (inline confirm popover/bar `"Delete list?"` when the list has items or when `prefs.confirmDeleteOthers` is enabled and `list.created_by !== currentUserId`).
  - **Quick-add row:**
    - Always visible near the top of the card (`"Add item…"` + `+` button). Pressing `Enter` inserts immediately and keeps focus in the input for rapid multi-item entry (e.g., typing a grocery run).
  - **Active items list:**
    - Accessible checkbox (`aria-label="Mark <content> complete"`), click-to-edit item text (`Enter`/blur saves, `Escape` cancels), and subtle hover/focus-visible controls for Move Up (`↑`), Move Down (`↓`), and Delete (`×`).
    - When `searchQuery` is active, matching items remain clearly visible (and if a match is inside Completed, auto-expand Completed while searching).
  - **Completed section (shown when `completed.length > 0`):**
    - Collapsible toggle (`Completed (N)`) collapsed by default if active items exist, or expanded when searching and a completed item matches.
    - Contains checked items (muted + strikethrough, clickable checkbox to uncheck back to active) and a `"Clear completed"` button that deletes all checked items in that list in one batch (`in("id", completedIds)`).

## 6. Decisions Left to the Builder

- Exact SVG icons for the Lists navbar tab and category badges (inline SVGs matching `Navbar.tsx` stroke style `strokeWidth="1.75"`).
- Exact optimistic temporary ID format (`temp-${crypto.randomUUID()}`) and rollback toast/inline error copy.
- Subtle Framer Motion / CSS transitions matching `.pressable` and existing design tokens.
