"use client";

import { useRef, useState } from "react";
import {
  LIST_CATEGORIES,
  LIST_CATEGORY_META,
  hasMatchingCompletedItem,
  listProgress,
  partitionListItems,
  type ListCategory,
  type ListItem,
  type SharedList,
} from "@/lib/lists";

type ListCardProps = {
  list: SharedList;
  items: ListItem[];
  currentUserId: string | null;
  confirmDeleteOthers: boolean;
  searchQuery: string;
  onUpdateList: (listId: string, patch: { name?: string; category?: ListCategory }) => Promise<void>;
  onDeleteList: (listId: string) => Promise<void>;
  onAddItem: (listId: string, content: string) => Promise<void>;
  onToggleItem: (itemId: string, isChecked: boolean) => Promise<void>;
  onUpdateItemContent: (itemId: string, content: string) => Promise<void>;
  onReorderItem: (listId: string, itemId: string, direction: "up" | "down") => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onClearCompleted: (listId: string) => Promise<void>;
};

export function ListCard({
  list,
  items,
  currentUserId,
  confirmDeleteOthers,
  searchQuery,
  onUpdateList,
  onDeleteList,
  onAddItem,
  onToggleItem,
  onUpdateItemContent,
  onReorderItem,
  onDeleteItem,
  onClearCompleted,
}: ListCardProps) {
  const [newItemText, setNewItemText] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(list.name);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemDraft, setItemDraft] = useState("");
  const [completedOpenPref, setCompletedOpenPref] = useState<boolean | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const addInputRef = useRef<HTMLInputElement | null>(null);

  const meta = LIST_CATEGORY_META[list.category];
  const { active, completed } = partitionListItems(items);
  const { checked, total } = listProgress(items);
  const allDone = total > 0 && checked === total;
  const searchMatchesCompleted = hasMatchingCompletedItem(completed, searchQuery);
  const showCompleted =
    searchMatchesCompleted || (completedOpenPref ?? active.length === 0);

  const needsDeleteConfirm =
    items.length > 0 ||
    (confirmDeleteOthers && Boolean(currentUserId) && list.created_by !== currentUserId);

  async function handleSaveTitle() {
    setEditingTitle(false);
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === list.name) {
      setTitleDraft(list.name);
      return;
    }
    await onUpdateList(list.id, { name: trimmed });
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newItemText.trim();
    if (!trimmed) return;
    setNewItemText("");
    void onAddItem(list.id, trimmed);
    addInputRef.current?.focus();
  }

  async function handleSaveItemContent(item: ListItem) {
    setEditingItemId(null);
    const trimmed = itemDraft.trim();
    if (!trimmed || trimmed === item.content) return;
    await onUpdateItemContent(item.id, trimmed);
  }

  async function handleConfirmDeleteList() {
    setBusyDelete(true);
    try {
      await onDeleteList(list.id);
    } finally {
      setBusyDelete(false);
      setConfirmingDelete(false);
    }
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  return (
    <section
      aria-label={list.name}
      className="flex flex-col overflow-hidden"
      style={{
        borderRadius: "var(--radius-xl)",
        border: "1px solid var(--border)",
        background: "var(--surface)",
        boxShadow: "var(--shadow-sm)",
      }}
    >
      {/* Card header */}
      <div
        className="flex items-center gap-2 px-3.5 py-2.5"
        style={{
          borderBottom: "0.5px solid var(--separator)",
          background: "var(--surface-2)",
        }}
      >
        <span
          aria-hidden
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: meta.color }}
        />

        {editingTitle ? (
          <input
            autoFocus
            name={`list-name-${list.id}`}
            value={titleDraft}
            maxLength={80}
            aria-label="Edit list name"
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={() => void handleSaveTitle()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSaveTitle();
              } else if (e.key === "Escape") {
                setTitleDraft(list.name);
                setEditingTitle(false);
              }
            }}
            className="min-w-0 flex-1 rounded-md px-1.5 py-0.5 text-sm font-semibold outline-none"
            style={{
              background: "var(--surface)",
              color: "var(--foreground)",
              boxShadow: "inset 0 0 0 1px var(--accent)",
            }}
          />
        ) : (
          <button
            type="button"
            title="Click to rename list"
            onClick={() => {
              setTitleDraft(list.name);
              setEditingTitle(true);
            }}
            className="min-w-0 flex-1 cursor-text truncate text-left text-sm font-semibold"
            style={{ color: "var(--foreground)" }}
          >
            {list.name}
          </button>
        )}

        <span
          className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
          style={{
            background: allDone ? "rgba(16, 185, 129, 0.14)" : "var(--surface-3)",
            color: allDone ? "#059669" : "var(--text-muted)",
          }}
        >
          {checked}/{total}
        </span>

        <select
          name={`list-category-${list.id}`}
          aria-label={`Category for ${list.name}`}
          value={list.category}
          onChange={(e) => {
            void onUpdateList(list.id, { category: e.target.value as ListCategory });
          }}
          className="shrink-0 cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-medium outline-none"
          style={{
            border: "0.5px solid var(--border)",
            background: "var(--surface)",
            color: "var(--text-secondary)",
          }}
        >
          {LIST_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {LIST_CATEGORY_META[cat].label}
            </option>
          ))}
        </select>

        <button
          type="button"
          aria-label={`Delete ${list.name}`}
          title="Delete list"
          onClick={() => {
            if (needsDeleteConfirm) {
              setConfirmingDelete((prev) => !prev);
            } else {
              void handleConfirmDeleteList();
            }
          }}
          className="pressable flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-xs hover:bg-[var(--surface-3)]"
          style={{ color: "var(--text-muted)" }}
        >
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6M14 11v6" />
          </svg>
        </button>
      </div>

      {/* Inline delete confirmation bar */}
      {confirmingDelete && (
        <div
          className="flex items-center justify-between gap-2 px-3.5 py-2 text-xs"
          style={{
            background: "rgba(239, 68, 68, 0.08)",
            borderBottom: "0.5px solid var(--separator)",
          }}
        >
          <span className="font-medium" style={{ color: "var(--color-danger)" }}>
            Delete &ldquo;{list.name}&rdquo;?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              className="pressable cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium"
              style={{
                background: "var(--surface)",
                color: "var(--text-secondary)",
                border: "0.5px solid var(--border)",
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyDelete}
              onClick={() => void handleConfirmDeleteList()}
              className="pressable cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
              style={{ background: "var(--color-danger)" }}
            >
              {busyDelete ? "Deleting…" : "Delete"}
            </button>
          </div>
        </div>
      )}

      {/* Quick-add input */}
      <form
        onSubmit={handleAddSubmit}
        className="flex items-center gap-2 px-3.5 py-2.5"
        style={{ borderBottom: "0.5px solid var(--separator)" }}
      >
        <input
          ref={addInputRef}
          name={`list-add-item-${list.id}`}
          value={newItemText}
          onChange={(e) => setNewItemText(e.target.value)}
          placeholder="Add item…"
          aria-label={`Add item to ${list.name}`}
          maxLength={200}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          style={{ color: "var(--foreground)" }}
        />
        <button
          type="submit"
          disabled={!newItemText.trim()}
          aria-label={`Submit item to ${list.name}`}
          className="pressable flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-35"
          style={{ background: "var(--accent)" }}
        >
          +
        </button>
      </form>

      {/* Active items */}
      <div className="flex flex-col px-2 py-1.5">
        {active.length === 0 ? (
          <p className="px-2 py-3 text-center text-xs" style={{ color: "var(--text-muted)" }}>
            {completed.length > 0 ? "All items checked off!" : "No items yet — add one above."}
          </p>
        ) : (
          <ul className="space-y-0.5">
            {active.map((item, idx) => {
              const isEditing = editingItemId === item.id;
              const isSearchHit =
                normalizedQuery.length > 0 && item.content.toLowerCase().includes(normalizedQuery);
              return (
                <li
                  key={item.id}
                  className="group flex items-center gap-2 rounded-lg px-1.5 py-1.5 transition-colors hover:bg-[var(--surface-2)]"
                  style={
                    isSearchHit
                      ? { background: "var(--accent-muted)" }
                      : undefined
                  }
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={false}
                    aria-label={`Mark ${item.content} complete`}
                    onClick={() => void onToggleItem(item.id, true)}
                    className="pressable flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors"
                    style={{
                      borderColor: "var(--border)",
                      background: "var(--surface)",
                    }}
                  />

                  {isEditing ? (
                    <input
                      autoFocus
                      name={`list-item-${item.id}`}
                      value={itemDraft}
                      maxLength={200}
                      aria-label="Edit item"
                      onChange={(e) => setItemDraft(e.target.value)}
                      onBlur={() => void handleSaveItemContent(item)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSaveItemContent(item);
                        } else if (e.key === "Escape") {
                          setEditingItemId(null);
                        }
                      }}
                      className="min-w-0 flex-1 rounded px-1.5 py-0.5 text-sm outline-none"
                      style={{
                        background: "var(--surface)",
                        color: "var(--foreground)",
                        boxShadow: "inset 0 0 0 1px var(--accent)",
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setItemDraft(item.content);
                        setEditingItemId(item.id);
                      }}
                      className="min-w-0 flex-1 cursor-text break-words text-left text-sm"
                      style={{ color: "var(--foreground)" }}
                    >
                      {item.content}
                    </button>
                  )}

                  <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move ${item.content} up`}
                      title="Move up"
                      onClick={() => void onReorderItem(list.id, item.id, "up")}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-xs hover:bg-[var(--surface-3)] disabled:cursor-not-allowed disabled:opacity-25"
                      style={{ color: "var(--text-muted)" }}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === active.length - 1}
                      aria-label={`Move ${item.content} down`}
                      title="Move down"
                      onClick={() => void onReorderItem(list.id, item.id, "down")}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-xs hover:bg-[var(--surface-3)] disabled:cursor-not-allowed disabled:opacity-25"
                      style={{ color: "var(--text-muted)" }}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${item.content}`}
                      title="Delete item"
                      onClick={() => void onDeleteItem(item.id)}
                      className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-sm hover:bg-[var(--surface-3)]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Collapsible Completed section */}
      {completed.length > 0 && (
        <div style={{ borderTop: "0.5px solid var(--separator)" }}>
          <div className="flex items-center justify-between px-3.5 py-2">
            <button
              type="button"
              onClick={() => setCompletedOpenPref(!showCompleted)}
              aria-expanded={showCompleted}
              className="flex cursor-pointer items-center gap-1.5 text-xs font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              <svg
                viewBox="0 0 16 16"
                className="h-3 w-3 transition-transform"
                style={{ transform: showCompleted ? "rotate(90deg)" : "rotate(0deg)" }}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M6 4l4 4-4 4" />
              </svg>
              Completed ({completed.length})
            </button>
            <button
              type="button"
              onClick={() => void onClearCompleted(list.id)}
              className="pressable cursor-pointer text-[11px] font-medium hover:underline"
              style={{ color: "var(--text-muted)" }}
            >
              Clear completed
            </button>
          </div>

          {showCompleted && (
            <ul className="space-y-0.5 px-2 pb-2">
              {completed.map((item) => {
                const isSearchHit =
                  normalizedQuery.length > 0 && item.content.toLowerCase().includes(normalizedQuery);
                return (
                  <li
                    key={item.id}
                    className="group flex items-center gap-2 rounded-lg px-1.5 py-1 hover:bg-[var(--surface-2)]"
                    style={
                      isSearchHit
                        ? { background: "var(--accent-muted)" }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={true}
                      aria-label={`Mark ${item.content} incomplete`}
                      onClick={() => void onToggleItem(item.id, false)}
                      className="pressable flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded text-white"
                      style={{ background: meta.color }}
                    >
                      <svg
                        viewBox="0 0 16 16"
                        className="h-3 w-3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="M3 8.5l3 3 7-7" />
                      </svg>
                    </button>
                    <span
                      className="min-w-0 flex-1 break-words text-sm line-through"
                      style={{ color: "var(--text-muted)" }}
                    >
                      {item.content}
                    </span>
                    <button
                      type="button"
                      aria-label={`Delete ${item.content}`}
                      title="Delete item"
                      onClick={() => void onDeleteItem(item.id)}
                      className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded text-sm opacity-100 transition-opacity hover:bg-[var(--surface-3)] sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                      style={{ color: "var(--text-muted)" }}
                    >
                      ×
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
