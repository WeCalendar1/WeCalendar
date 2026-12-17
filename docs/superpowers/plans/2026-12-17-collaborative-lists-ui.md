# Collaborative Lists UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans or superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a dedicated, side-by-side multi-card Collaborative Lists screen backed by the existing `public.lists` and `public.list_items` Supabase tables, realtime publication, and notification triggers.

**Architecture:** Add `"lists"` to `ScreenView` and `Navbar`, extract all list sorting/filtering/reordering/partitioning rules into pure tested helpers (`src/lib/lists.ts`), render a responsive multi-card board (`src/components/Lists/ListsApp.tsx` + `ListCard.tsx`), and wire workspace-scoped loading, optimistic CRUD, realtime sync, and notification deep-linking in `AppShell.tsx`.

**Tech Stack:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Supabase JS + Realtime, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-17-collaborative-lists-ui-design.md`

## Global Constraints

- Zero new SQL migrations and zero new npm dependencies.
- Never mutate refs during render (`react-hooks/refs`) and never call `setState` synchronously inside `useEffect` (`react-hooks/set-state-in-effect`).
- Never insert into `public.notifications` from client code; rely on existing DB triggers.
- Do not rely on `payload.old.group_id` or `payload.old.list_id` for realtime `DELETE` events (neither table sets `REPLICA IDENTITY FULL`).
- Match existing CSS design tokens (`--surface`, `--surface-2`, `--border`, `--separator`, `--hairline`, `--accent`, `--radius-xl`, `.segmented`, `.pressable`).

## Review Focus

1. **Duplicate / tied `sort_order` values (e.g. legacy rows all at `0`):** Reordering an active item up or down must normalize `sort_order` across active items (`0, 10, 20, ...`) so swaps always stick in Postgres and never get stuck on identical numbers.
2. **Checked items mixed between active items in `sort_order`:** Reordering active items must ignore checked items so pressing Up/Down always moves the item past its visible active neighbor rather than a hidden completed item.
3. **Rapid item addition / whitespace-only inputs:** Blank/whitespace list names or item contents must be rejected without calling Supabase; valid inputs trim cleanly and compute `nextSortOrder` above all existing items in that list.
4. **Notification routing backwards compatibility:** List notifications (`category: "lists"`, `note_id: null`) must open `"lists"`, while note notifications (`category: "lists"`, `note_id: "<uuid>"`) must still open `"notes"`, and existing event/invite/nudge notifications must still open `"calendar"`.
5. **Workspace switching race:** Switching workspaces mid-fetch must not apply a stale workspace's `lists` or `list_items` into the newly selected workspace.

---

### Task 1: Pure Lists Domain Helpers & Notification Routing (TDD)

**Files:**
- Create: `src/lib/lists.ts`
- Create: `src/lib/lists.test.ts`
- Modify: `src/lib/calendar.ts:1-3`
- Modify: `src/lib/notifications.ts:121-205`
- Modify: `src/lib/notifications.test.ts`

**Interfaces:**
- Produces in `src/lib/calendar.ts`:
  - `export type ScreenView = "calendar" | "notes" | "lists" | "map";`
- Produces in `src/lib/lists.ts`:
  - `export type SharedList = Tables<"lists">;`
  - `export type ListItem = Tables<"list_items">;`
  - `export type ListCategory = SharedList["category"];`
  - `export type ListFilter = "all" | ListCategory;`
  - `export const LIST_CATEGORIES = ["grocery", "todo", "wishlist", "custom"] as const;`
  - `export const LIST_CATEGORY_META: Record<ListCategory, { label: string; color: string; defaultName: string }>;`
  - `export const STARTER_LIST_TEMPLATES: readonly { name: string; category: ListCategory }[];`
  - `export function isListCategory(value: string): value is ListCategory`
  - `export function sortLists(lists: readonly SharedList[]): SharedList[]`
  - `export function sortListItems(items: readonly ListItem[]): ListItem[]`
  - `export function groupItemsByListId(items: readonly ListItem[]): Map<string, ListItem[]>`
  - `export function partitionListItems(items: readonly ListItem[]): { active: ListItem[]; completed: ListItem[] }`
  - `export function nextSortOrder(items: readonly Pick<ListItem, "sort_order">[]): number`
  - `export function computeReorderedItems(items: readonly ListItem[], itemId: string, direction: "up" | "down"): { nextItems: ListItem[]; updates: Array<{ id: string; sort_order: number }> } | null`
  - `export function filterLists(lists: readonly SharedList[], itemsByListId: ReadonlyMap<string, readonly ListItem[]>, filter: ListFilter, searchQuery: string): SharedList[]`
  - `export function listProgress(items: readonly Pick<ListItem, "is_checked">[]): { checked: number; total: number }`
  - `export function hasMatchingCompletedItem(completed: readonly Pick<ListItem, "content">[], searchQuery: string): boolean`
- Produces in `src/lib/notifications.ts`:
  - `NotificationNavigationTarget["screenView"]`: `"calendar" | "notes" | "lists"`
  - `resolveNotificationNavigation` accepts optional `category?: AppNotification["category"]` and returns `screenView: "lists"` when `notification.category === "lists" && !notification.note_id && !notification.event_id`.

- [ ] **Step 1: Write failing tests in `src/lib/lists.test.ts` and `src/lib/notifications.test.ts`**
  - Test `isListCategory`, `sortLists` (stable `created_at` asc + `id` tiebreak), `sortListItems` (`sort_order` asc, `created_at` asc, `id` tiebreak), `groupItemsByListId`, `partitionListItems`, `nextSortOrder` (empty -> `0`, max `20` -> `30`), `computeReorderedItems` (normal swap, tied `sort_order: 0` normalization, ignoring checked items sitting between active items, out-of-bounds returns `null`), `filterLists` (category + title match + item content match + empty query), `listProgress`, `hasMatchingCompletedItem`.
  - Add test in `src/lib/notifications.test.ts` verifying `category: "lists"` with `note_id: null` resolves to `screenView: "lists"` (including workspace switch), while `category: "lists"` with a `note_id` still resolves to `screenView: "notes"`.
- [ ] **Step 2: Run tests to verify they fail**
  - Run: `npx vitest run src/lib/lists.test.ts src/lib/notifications.test.ts`
  - Expected: FAIL (module missing / assertion fails).
- [ ] **Step 3: Implement `src/lib/lists.ts`, update `src/lib/calendar.ts` and `src/lib/notifications.ts`**
- [ ] **Step 4: Run tests to verify they pass**
  - Run: `npx vitest run src/lib/lists.test.ts src/lib/notifications.test.ts`
  - Expected: PASS.

---

### Task 2: Multi-Card Board Components (`ListsApp` & `ListCard`)

**Files:**
- Create: `src/components/Lists/ListCard.tsx`
- Create: `src/components/Lists/ListsApp.tsx`
- Create: `src/components/Lists/index.ts`

**Interfaces:**
- Consumes: `src/lib/lists.ts` (`SharedList`, `ListItem`, `ListCategory`, `ListFilter`, `LIST_CATEGORIES`, `LIST_CATEGORY_META`, `STARTER_LIST_TEMPLATES`, `filterLists`, `groupItemsByListId`, `partitionListItems`, `listProgress`, `hasMatchingCompletedItem`).
- Produces (`ListsAppProps`):
  ```ts
  export type ListsAppProps = {
    groupId: string | null;
    currentUserId: string | null;
    confirmDeleteOthers: boolean;
    lists: SharedList[];
    items: ListItem[];
    searchQuery: string;
    loading: boolean;
    error: string | null;
    onClearError: () => void;
    onClearSearch: () => void;
    onCreateList: (name: string, category: ListCategory) => Promise<void>;
    onUpdateList: (listId: string, patch: { name?: string; category?: ListCategory }) => Promise<void>;
    onDeleteList: (listId: string) => Promise<void>;
    onAddItem: (listId: string, content: string) => Promise<void>;
    onToggleItem: (itemId: string, isChecked: boolean) => Promise<void>;
    onUpdateItemContent: (itemId: string, content: string) => Promise<void>;
    onReorderItem: (listId: string, itemId: string, direction: "up" | "down") => Promise<void>;
    onDeleteItem: (itemId: string) => Promise<void>;
    onClearCompleted: (listId: string) => Promise<void>;
    onOpenWorkspaceModal?: () => void;
  };
  ```

- [ ] **Step 1: Implement `src/components/Lists/ListCard.tsx`**
  - Category color dot, click-to-edit list title (`Enter`/blur saves, `Escape` cancels), `checked/total` progress pill (green when all checked & `total > 0`), compact category `<select>`, Delete list action with inline confirm bar when list has items or `confirmDeleteOthers && list.created_by !== currentUserId`.
  - Quick-add input (`"Add item…"`) that submits on `Enter` and keeps focus in the input for rapid entry.
  - Active items with checkbox, click-to-edit content, Move Up (`↑`), Move Down (`↓`), Delete (`×`).
  - Collapsible `Completed (N)` section (auto-expanded while `searchQuery` matches a completed item, or when all items are completed) with uncheck checkboxes and `Clear completed` button.
- [ ] **Step 2: Implement `src/components/Lists/ListsApp.tsx` and `src/components/Lists/index.ts`**
  - Zero-workspace empty state with `"Join a workspace to use Lists"` + `"Create or join workspace"` button.
  - Top bar with segmented category filter pills (`All`, `Grocery`, `To-do`, `Wishlist`, `Custom` + counts) and `+ New list` toggleable creation strip.
  - Empty-workspace starter template cards (`Grocery`, `To-do`, `Wishlist`, plus custom) when `lists.length === 0`.
  - No-matches state with `"Clear filters"` when filters/search hide all lists.
  - Responsive multi-card grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start`).
- [ ] **Step 3: Run typecheck & lint on new components**
  - Run: `npx tsc --noEmit; npm run lint`

---

### Task 3: Wire `Navbar` & `AppShell` (State, Optimistic CRUD, Realtime & Notification Deep-Links)

**Files:**
- Modify: `src/components/Navbar/Navbar.tsx`
- Modify: `src/components/AppShell/AppShell.tsx`

**Interfaces:**
- Consumes: `ScreenView` (`"lists"`), `ListsApp`, `src/lib/lists.ts`, `resolveNotificationNavigation`.

- [ ] **Step 1: Update `src/components/Navbar/Navbar.tsx`**
  - Add `"lists"` entry with checklist icon to `SCREENS` between `"notes"` and `"map"`.
  - Update non-calendar title (`"Notes"` / `"Lists"` / `"Map"`) and search placeholder/aria-label (`"Search lists…"` / `"Search lists"`).
- [ ] **Step 2: Wire `lists` and `list_items` state, realtime, CRUD handlers, search, and notification routing in `src/components/AppShell/AppShell.tsx`**
  - Add `lists`, `listItems`, `listsLoading`, `listsError`, `listsSearchQuery`, `listsLoadSeqRef`, `listsRef`, `listItemsRef`.
  - Add `loadLists(groupId)` guarded by `listsLoadSeqRef` so stale workspace fetches never clobber the active workspace.
  - Subscribe to Supabase Realtime for `public.lists` and `public.list_items` (reloading active workspace lists on `lists` changes for `activeGroupId` or deletes matching `listsRef`, and on `list_items` changes matching `listsRef` or deletes matching `listItemsRef`).
  - Implement optimistic CRUD handlers (`handleCreateList`, `handleUpdateList`, `handleDeleteList`, `handleAddListItem`, `handleToggleListItem`, `handleUpdateListItemContent`, `handleReorderListItem`, `handleDeleteListItem`, `handleClearCompletedListItems`) with rollback & error reporting on failure.
  - Route `nav.screenView === "lists"` in `handleSelectNotification` (closing event modal, clearing `listsSearchQuery`, switching to `"lists"`).
  - Render `<ListsApp ... />` when `screenView === "lists"`.
- [ ] **Step 3: Full verification**
  - Run: `npx tsc --noEmit`, `npm run lint`, `npm test`, `npm run build`.
- [ ] **Step 4: Independent final code review**
  - Dispatch a fresh `research` subagent to review the full diff against the spec and coding standards.
