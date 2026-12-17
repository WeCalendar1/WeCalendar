import type { Tables } from "@/types/database";

export type SharedList = Tables<"lists">;
export type ListItem = Tables<"list_items">;
export type ListCategory = SharedList["category"];
export type ListFilter = "all" | ListCategory;

export const LIST_CATEGORIES = ["grocery", "todo", "wishlist", "custom"] as const;

export const LIST_CATEGORY_META: Record<
  ListCategory,
  { label: string; color: string; defaultName: string }
> = {
  grocery: { label: "Grocery", color: "#10b981", defaultName: "Groceries" },
  todo: { label: "To-do", color: "#6366f1", defaultName: "To-do" },
  wishlist: { label: "Wishlist", color: "#f59e0b", defaultName: "Wishlist" },
  custom: { label: "Custom", color: "#64748b", defaultName: "Shared list" },
};

export const STARTER_LIST_TEMPLATES: readonly { name: string; category: ListCategory }[] = [
  { name: "Groceries", category: "grocery" },
  { name: "To-do", category: "todo" },
  { name: "Wishlist", category: "wishlist" },
];

export function isListCategory(value: string): value is ListCategory {
  return (LIST_CATEGORIES as readonly string[]).includes(value);
}

export function sortLists(lists: readonly SharedList[]): SharedList[] {
  return [...lists].sort((a, b) => {
    const cmp = a.created_at.localeCompare(b.created_at);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
}

export function sortListItems(items: readonly ListItem[]): ListItem[] {
  return [...items].sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    const cmp = a.created_at.localeCompare(b.created_at);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });
}

export function groupItemsByListId(items: readonly ListItem[]): Map<string, ListItem[]> {
  const map = new Map<string, ListItem[]>();
  for (const item of items) {
    const bucket = map.get(item.list_id);
    if (bucket) {
      bucket.push(item);
    } else {
      map.set(item.list_id, [item]);
    }
  }
  for (const [listId, bucket] of map.entries()) {
    map.set(listId, sortListItems(bucket));
  }
  return map;
}

export function partitionListItems(items: readonly ListItem[]): {
  active: ListItem[];
  completed: ListItem[];
} {
  const sorted = sortListItems(items);
  const active: ListItem[] = [];
  const completed: ListItem[] = [];
  for (const item of sorted) {
    if (item.is_checked) {
      completed.push(item);
    } else {
      active.push(item);
    }
  }
  return { active, completed };
}

export function nextSortOrder(items: readonly Pick<ListItem, "sort_order">[]): number {
  if (items.length === 0) return 0;
  let max = items[0]!.sort_order;
  for (let i = 1; i < items.length; i++) {
    if (items[i]!.sort_order > max) max = items[i]!.sort_order;
  }
  return max + 10;
}

export function computeReorderedItems(
  items: readonly ListItem[],
  itemId: string,
  direction: "up" | "down",
): {
  nextItems: ListItem[];
  updates: Array<{ id: string; sort_order: number }>;
} | null {
  const { active, completed } = partitionListItems(items);
  const index = active.findIndex((item) => item.id === itemId);
  if (index === -1) return null;

  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= active.length) return null;

  const reorderedActive = [...active];
  const [moved] = reorderedActive.splice(index, 1);
  reorderedActive.splice(targetIndex, 0, moved!);

  const updates: Array<{ id: string; sort_order: number }> = [];
  const normalizedActive = reorderedActive.map((item, idx) => {
    const nextOrder = idx * 10;
    if (item.sort_order !== nextOrder) {
      updates.push({ id: item.id, sort_order: nextOrder });
      return { ...item, sort_order: nextOrder };
    }
    return item;
  });

  return {
    nextItems: sortListItems([...normalizedActive, ...completed]),
    updates,
  };
}

export function filterLists(
  lists: readonly SharedList[],
  itemsByListId: ReadonlyMap<string, readonly ListItem[]>,
  filter: ListFilter,
  searchQuery: string,
): SharedList[] {
  const q = searchQuery.trim().toLowerCase();
  const sorted = sortLists(lists);
  return sorted.filter((list) => {
    if (filter !== "all" && list.category !== filter) return false;
    if (!q) return true;
    if (list.name.toLowerCase().includes(q)) return true;
    const listItems = itemsByListId.get(list.id) ?? [];
    return listItems.some((item) => item.content.toLowerCase().includes(q));
  });
}

export function listProgress(items: readonly Pick<ListItem, "is_checked">[]): {
  checked: number;
  total: number;
} {
  let checked = 0;
  for (const item of items) {
    if (item.is_checked) checked += 1;
  }
  return { checked, total: items.length };
}

export function hasMatchingCompletedItem(
  completed: readonly Pick<ListItem, "content">[],
  searchQuery: string,
): boolean {
  const q = searchQuery.trim().toLowerCase();
  if (!q) return false;
  return completed.some((item) => item.content.toLowerCase().includes(q));
}

export function isOptimisticItemId(id: string): boolean {
  return id.startsWith("temp-");
}

export function reconcileAddedItem(
  items: readonly ListItem[],
  tempId: string,
  saved: ListItem,
): ListItem[] {
  const hasTemp = items.some((item) => item.id === tempId);
  const withoutDup = items.filter((item) => item.id !== saved.id);
  return hasTemp
    ? withoutDup.map((item) => (item.id === tempId ? saved : item))
    : [...withoutDup, saved];
}

export function mergeServerItemsWithPending(
  serverItems: readonly ListItem[],
  currentItems: readonly ListItem[],
  validListIds: ReadonlySet<string>,
): ListItem[] {
  const pending = currentItems.filter(
    (item) => isOptimisticItemId(item.id) && validListIds.has(item.list_id),
  );
  if (pending.length === 0) return [...serverItems];
  return [...serverItems, ...pending];
}
