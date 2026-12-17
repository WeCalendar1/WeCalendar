"use client";

import { useMemo, useState } from "react";
import {
  LIST_CATEGORIES,
  LIST_CATEGORY_META,
  STARTER_LIST_TEMPLATES,
  filterLists,
  groupItemsByListId,
  type ListCategory,
  type ListFilter,
  type ListItem,
  type SharedList,
} from "@/lib/lists";
import { ListCard } from "./ListCard";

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
  onCreateList: (name: string, category: ListCategory) => Promise<boolean>;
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

export function ListsApp({
  groupId,
  currentUserId,
  confirmDeleteOthers,
  lists,
  items,
  searchQuery,
  loading,
  error,
  onClearError,
  onClearSearch,
  onCreateList,
  onUpdateList,
  onDeleteList,
  onAddItem,
  onToggleItem,
  onUpdateItemContent,
  onReorderItem,
  onDeleteItem,
  onClearCompleted,
  onOpenWorkspaceModal,
}: ListsAppProps) {
  const [filter, setFilter] = useState<ListFilter>("all");
  const [composerOpen, setComposerOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<ListCategory>("grocery");
  const [creating, setCreating] = useState(false);

  const itemsByListId = useMemo(() => groupItemsByListId(items), [items]);
  const visibleLists = useMemo(
    () => filterLists(lists, itemsByListId, filter, searchQuery),
    [lists, itemsByListId, filter, searchQuery],
  );

  const countsByCategory = useMemo(() => {
    const counts: Record<ListFilter, number> = {
      all: lists.length,
      grocery: 0,
      todo: 0,
      wishlist: 0,
      custom: 0,
    };
    for (const list of lists) {
      counts[list.category] += 1;
    }
    return counts;
  }, [lists]);

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const ok = await onCreateList(trimmed, newCategory);
      if (ok) {
        setNewName("");
        setComposerOpen(false);
        if (filter !== "all" && filter !== newCategory) {
          setFilter("all");
        }
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateTemplate(name: string, category: ListCategory) {
    if (creating) return;
    setCreating(true);
    try {
      const ok = await onCreateList(name, category);
      if (ok && filter !== "all" && filter !== category) {
        setFilter("all");
      }
    } finally {
      setCreating(false);
    }
  }

  if (!groupId) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-8 text-center">
        <p className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
          Join a workspace to use Lists
        </p>
        <p className="mt-2 max-w-sm text-sm" style={{ color: "var(--text-secondary)" }}>
          Shared grocery lists, to-dos, and wishlists sync in real time with your workspace.
        </p>
        {onOpenWorkspaceModal && (
          <button
            type="button"
            onClick={onOpenWorkspaceModal}
            className="pressable mt-4 cursor-pointer px-4 py-2 text-sm font-semibold text-white"
            style={{ borderRadius: "var(--radius-full)", background: "var(--accent)" }}
          >
            Create or join workspace
          </button>
        )}
      </div>
    );
  }

  const filterOptions: Array<{ id: ListFilter; label: string }> = [
    { id: "all", label: "All" },
    ...LIST_CATEGORIES.map((cat) => ({ id: cat, label: LIST_CATEGORY_META[cat].label })),
  ];

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden p-3 sm:p-4">
      <div
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
        style={{
          borderRadius: "var(--radius-xl)",
          border: "1.5px solid var(--border)",
          background: "var(--surface)",
        }}
      >
        {/* Top toolbar */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
          style={{
            borderBottom: "0.5px solid var(--separator)",
            background: "var(--surface-2)",
          }}
        >
          <div className="segmented overflow-x-auto" role="group" aria-label="List category filters">
            {filterOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="segmented-item pressable flex items-center gap-1.5 whitespace-nowrap"
                data-active={filter === opt.id}
                aria-pressed={filter === opt.id}
                onClick={() => setFilter(opt.id)}
              >
                <span>{opt.label}</span>
                {countsByCategory[opt.id] > 0 && (
                  <span className="text-[10px] opacity-70 tabular-nums">
                    {countsByCategory[opt.id]}
                  </span>
                )}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              setComposerOpen((prev) => !prev);
              if (filter !== "all") setNewCategory(filter);
            }}
            className="pressable shrink-0 cursor-pointer px-3.5 py-1.5 text-xs font-semibold text-white"
            style={{ borderRadius: "var(--radius-full)", background: "var(--accent)" }}
          >
            {composerOpen ? "Close" : "+ New list"}
          </button>
        </div>

        {/* Inline new-list composer */}
        {composerOpen && (
          <form
            onSubmit={(e) => void handleCreateSubmit(e)}
            className="flex flex-wrap items-center gap-2 px-3.5 py-2.5"
            style={{
              borderBottom: "0.5px solid var(--separator)",
              background: "var(--surface-2)",
            }}
          >
            <input
              autoFocus
              id="new-list-name"
              name="new-list-name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setComposerOpen(false);
                }
              }}
              placeholder="List name (e.g. Costco run, Weekend chores…)"
              aria-label="New list name"
              maxLength={80}
              className="min-w-[14rem] flex-1 px-3 py-1.5 text-sm outline-none"
              style={{
                borderRadius: "var(--radius-full)",
                background: "var(--surface)",
                boxShadow: "inset 0 0 0 0.5px var(--hairline)",
                color: "var(--foreground)",
              }}
            />
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="New list category">
              {LIST_CATEGORIES.map((cat) => {
                const active = newCategory === cat;
                const meta = LIST_CATEGORY_META[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setNewCategory(cat)}
                    className="pressable cursor-pointer px-2.5 py-1 text-xs font-semibold"
                    style={{
                      borderRadius: "var(--radius-full)",
                      background: active ? meta.color : "var(--surface)",
                      color: active ? "#fff" : "var(--text-secondary)",
                      border: active ? "1px solid transparent" : "1px solid var(--border)",
                    }}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setComposerOpen(false)}
              className="pressable cursor-pointer px-3 py-1.5 text-xs font-medium"
              style={{
                borderRadius: "var(--radius-full)",
                background: "var(--surface)",
                color: "var(--text-secondary)",
                border: "1px solid var(--border)",
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!newName.trim() || creating}
              className="pressable cursor-pointer px-3.5 py-1.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              style={{ borderRadius: "var(--radius-full)", background: "var(--accent)" }}
            >
              {creating ? "Creating…" : "Create"}
            </button>
          </form>
        )}

        {/* Error banner */}
        {error && (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium"
            style={{
              background: "rgba(239, 68, 68, 0.08)",
              color: "var(--color-danger)",
              borderBottom: "0.5px solid var(--separator)",
            }}
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onClearError}
              className="cursor-pointer font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Scrollable multi-card board */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {loading && lists.length === 0 ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="h-44 animate-pulse"
                  style={{
                    borderRadius: "var(--radius-xl)",
                    background: "var(--surface-2)",
                    border: "1px solid var(--border)",
                  }}
                />
              ))}
            </div>
          ) : lists.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-12 text-center">
              <p className="text-base font-semibold" style={{ color: "var(--foreground)" }}>
                Start your shared lists board
              </p>
              <p className="mt-1.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                Keep groceries, to-dos, and wishlists side by side so everyone can glance and check items off live.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {STARTER_LIST_TEMPLATES.map((tpl) => {
                  const meta = LIST_CATEGORY_META[tpl.category];
                  return (
                    <button
                      key={tpl.category}
                      type="button"
                      disabled={creating}
                      onClick={() => void handleCreateTemplate(tpl.name, tpl.category)}
                      className="pressable flex cursor-pointer items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-50"
                      style={{
                        borderRadius: "var(--radius-full)",
                        background: "var(--surface-2)",
                        color: "var(--foreground)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <span
                        aria-hidden
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ background: meta.color }}
                      />
                      + {tpl.name}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setNewCategory("custom");
                    setComposerOpen(true);
                  }}
                  className="pressable cursor-pointer px-4 py-2 text-xs font-semibold text-white"
                  style={{ borderRadius: "var(--radius-full)", background: "var(--accent)" }}
                >
                  + Custom list
                </button>
              </div>
            </div>
          ) : visibleLists.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm font-semibold" style={{ color: "var(--foreground)" }}>
                No lists match your filter
              </p>
              <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>
                Try switching categories or clearing the search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilter("all");
                  onClearSearch();
                }}
                className="pressable mt-3 cursor-pointer px-3.5 py-1.5 text-xs font-semibold"
                style={{
                  borderRadius: "var(--radius-full)",
                  background: "var(--surface-2)",
                  color: "var(--foreground)",
                  border: "1px solid var(--border)",
                }}
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visibleLists.map((list) => (
                <ListCard
                  key={list.id}
                  list={list}
                  items={itemsByListId.get(list.id) ?? []}
                  currentUserId={currentUserId}
                  confirmDeleteOthers={confirmDeleteOthers}
                  searchQuery={searchQuery}
                  onUpdateList={onUpdateList}
                  onDeleteList={onDeleteList}
                  onAddItem={onAddItem}
                  onToggleItem={onToggleItem}
                  onUpdateItemContent={onUpdateItemContent}
                  onReorderItem={onReorderItem}
                  onDeleteItem={onDeleteItem}
                  onClearCompleted={onClearCompleted}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
