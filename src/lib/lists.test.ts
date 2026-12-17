import { describe, expect, it } from "vitest";
import {
  LIST_CATEGORIES,
  LIST_CATEGORY_META,
  STARTER_LIST_TEMPLATES,
  computeReorderedItems,
  filterLists,
  groupItemsByListId,
  hasMatchingCompletedItem,
  isListCategory,
  isOptimisticItemId,
  listProgress,
  mergeServerItemsWithPending,
  nextSortOrder,
  partitionListItems,
  reconcileAddedItem,
  sortListItems,
  sortLists,
  type ListItem,
  type SharedList,
} from "./lists";

function makeList(overrides: Partial<SharedList> & { id: string; name: string }): SharedList {
  return {
    group_id: "g1",
    category: "custom",
    created_by: "u1",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

function makeItem(overrides: Partial<ListItem> & { id: string; list_id: string; content: string }): ListItem {
  return {
    is_checked: false,
    sort_order: 0,
    created_by: "u1",
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    ...overrides,
  };
}

describe("lists domain helpers", () => {
  it("validates list categories and exposes starter templates", () => {
    for (const cat of LIST_CATEGORIES) {
      expect(isListCategory(cat)).toBe(true);
      expect(LIST_CATEGORY_META[cat].label.length).toBeGreaterThan(0);
    }
    expect(isListCategory("notes")).toBe(false);
    expect(STARTER_LIST_TEMPLATES.map((t) => t.category)).toEqual(["grocery", "todo", "wishlist"]);
  });

  it("sorts lists deterministically by created_at ascending then id", () => {
    const a = makeList({ id: "l-b", name: "B", created_at: "2026-12-02T10:00:00Z" });
    const b = makeList({ id: "l-a", name: "A", created_at: "2026-12-01T10:00:00Z" });
    const c = makeList({ id: "l-0", name: "Zero", created_at: "2026-12-01T10:00:00Z" });

    expect(sortLists([a, b, c]).map((l) => l.id)).toEqual(["l-0", "l-a", "l-b"]);
  });

  it("sorts list items by sort_order, created_at, then id and partitions active vs completed", () => {
    const i1 = makeItem({ id: "i1", list_id: "l1", content: "Eggs", sort_order: 20 });
    const i2 = makeItem({ id: "i2", list_id: "l1", content: "Milk", sort_order: 10, is_checked: true });
    const i3 = makeItem({ id: "i3", list_id: "l1", content: "Bread", sort_order: 10, created_at: "2026-12-01T09:00:00Z" });
    const i4 = makeItem({ id: "i4", list_id: "l1", content: "Butter", sort_order: 30, is_checked: true });

    expect(sortListItems([i1, i2, i3, i4]).map((i) => i.id)).toEqual(["i3", "i2", "i1", "i4"]);
    const { active, completed } = partitionListItems([i1, i2, i3, i4]);
    expect(active.map((i) => i.id)).toEqual(["i3", "i1"]);
    expect(completed.map((i) => i.id)).toEqual(["i2", "i4"]);
  });

  it("computes nextSortOrder cleanly above the highest item sort_order", () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([{ sort_order: 0 }])).toBe(10);
    expect(nextSortOrder([{ sort_order: 10 }, { sort_order: 25 }, { sort_order: 5 }])).toBe(35);
  });

  it("reorders active items cleanly even when sort_order values are tied or checked items sit between them", () => {
    const a = makeItem({ id: "a", list_id: "l1", content: "First", sort_order: 0, created_at: "2026-12-01T01:00:00Z" });
    const doneMid = makeItem({ id: "done", list_id: "l1", content: "Done mid", sort_order: 0, is_checked: true, created_at: "2026-12-01T02:00:00Z" });
    const b = makeItem({ id: "b", list_id: "l1", content: "Second", sort_order: 0, created_at: "2026-12-01T03:00:00Z" });
    const c = makeItem({ id: "c", list_id: "l1", content: "Third", sort_order: 0, created_at: "2026-12-01T04:00:00Z" });

    // Out-of-bounds moves return null
    expect(computeReorderedItems([a, doneMid, b, c], "a", "up")).toBeNull();
    expect(computeReorderedItems([a, doneMid, b, c], "c", "down")).toBeNull();
    expect(computeReorderedItems([a, doneMid, b, c], "done", "up")).toBeNull();

    // Move "b" up past "a" (ignoring checked "done") and normalize sort_order
    const moved = computeReorderedItems([a, doneMid, b, c], "b", "up");
    expect(moved).not.toBeNull();
    const activeAfterUp = partitionListItems(moved!.nextItems).active;
    expect(activeAfterUp.map((i) => ({ id: i.id, sort_order: i.sort_order }))).toEqual([
      { id: "b", sort_order: 0 },
      { id: "a", sort_order: 10 },
      { id: "c", sort_order: 20 },
    ]);
    // "b" already had sort_order 0, so only rows whose sort_order changed need DB updates
    expect(moved!.updates).toEqual([
      { id: "a", sort_order: 10 },
      { id: "c", sort_order: 20 },
    ]);

    // Move "b" down again from normalized items: only swapped pair changes
    const movedBack = computeReorderedItems(moved!.nextItems, "b", "down");
    expect(movedBack).not.toBeNull();
    expect(partitionListItems(movedBack!.nextItems).active.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(movedBack!.updates).toEqual([
      { id: "a", sort_order: 0 },
      { id: "b", sort_order: 10 },
    ]);
  });

  it("groups items by list id, filters lists by category and search (title or item), and computes progress", () => {
    const grocery = makeList({ id: "l1", name: "Weekly Groceries", category: "grocery" });
    const todo = makeList({ id: "l2", name: "Weekend Chores", category: "todo" });
    const wish = makeList({ id: "l3", name: "Gift Ideas", category: "wishlist" });

    const items = [
      makeItem({ id: "i1", list_id: "l1", content: "Oat milk", is_checked: true }),
      makeItem({ id: "i2", list_id: "l1", content: "Avocados", is_checked: false }),
      makeItem({ id: "i3", list_id: "l2", content: "Vacuum rug", is_checked: false }),
    ];

    const map = groupItemsByListId(items);
    expect(map.get("l1")?.length).toBe(2);
    expect(map.get("l3")).toBeUndefined();

    expect(filterLists([grocery, todo, wish], map, "all", "").map((l) => l.id)).toEqual(["l1", "l2", "l3"]);
    expect(filterLists([grocery, todo, wish], map, "todo", "").map((l) => l.id)).toEqual(["l2"]);
    expect(filterLists([grocery, todo, wish], map, "all", "avocado").map((l) => l.id)).toEqual(["l1"]);
    expect(filterLists([grocery, todo, wish], map, "all", "gift").map((l) => l.id)).toEqual(["l3"]);
    expect(filterLists([grocery, todo, wish], map, "wishlist", "avocado")).toEqual([]);

    expect(listProgress(map.get("l1") ?? [])).toEqual({ checked: 1, total: 2 });
    expect(listProgress([])).toEqual({ checked: 0, total: 0 });
    expect(hasMatchingCompletedItem([{ content: "Oat milk" }], "MILK")).toBe(true);
    expect(hasMatchingCompletedItem([{ content: "Oat milk" }], "bread")).toBe(false);
    expect(hasMatchingCompletedItem([{ content: "Oat milk" }], "   ")).toBe(false);
  });

  it("reconciles optimistic adds cleanly even when Realtime already delivered the saved row", () => {
    const temp = makeItem({ id: "temp-1", list_id: "l1", content: "Apples" });
    const saved = makeItem({ id: "real-1", list_id: "l1", content: "Apples" });
    const other = makeItem({ id: "real-2", list_id: "l1", content: "Bananas" });

    // Normal case: temp is still present
    expect(reconcileAddedItem([other, temp], "temp-1", saved).map((i) => i.id)).toEqual([
      "real-2",
      "real-1",
    ]);

    // Race case: Realtime already replaced list items with [other, saved] (temp gone)
    expect(reconcileAddedItem([other, saved], "temp-1", saved).map((i) => i.id)).toEqual([
      "real-2",
      "real-1",
    ]);

    // Race case: Both temp and saved present -> deduplicated cleanly
    expect(reconcileAddedItem([other, temp, saved], "temp-1", saved).map((i) => i.id)).toEqual([
      "real-2",
      "real-1",
    ]);

    expect(isOptimisticItemId("temp-abc")).toBe(true);
    expect(isOptimisticItemId("real-1")).toBe(false);

    // Server reload preserves pending temp items only for still-valid lists
    const orphanTemp = makeItem({ id: "temp-2", list_id: "deleted-list", content: "Gone" });
    const merged = mergeServerItemsWithPending([other], [other, temp, orphanTemp], new Set(["l1"]));
    expect(merged.map((i) => i.id)).toEqual(["real-2", "temp-1"]);
  });
});
