"use client";

import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import Blockquote from "@tiptap/extension-blockquote";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import type { Json } from "@/types/database";
import { EMPTY_TIPTAP_DOC, serializeNoteContent } from "@/lib/notes";
import { NoteToolbar } from "./NoteToolbar";
import { LineHeight, CustomBullet } from "./NoteEditorExtensions";

const SAVE_DEBOUNCE_MS = 500;

type NoteEditorProps = {
  noteId: string;
  title: string;
  content: Json;
  onDraftChange: (patch: { title?: string; content?: Json }) => void;
  onSave: (patch: { title?: string; content?: Json }) => void;
  readOnly?: boolean;
};

export function NoteEditor({
  noteId,
  title,
  content,
  onDraftChange,
  onSave,
  readOnly = false,
}: NoteEditorProps) {
  const [localTitle, setLocalTitle] = useState(title);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSave = useRef<{ title?: string; content?: Json }>({});
  const lastNoteId = useRef(noteId);
  const onSaveRef = useRef(onSave);
  const syncedContentKey = useRef(serializeNoteContent(content));
  const syncedTitle = useRef(title);
  const acceptingContentUpdates = useRef(false);

  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  const flushSave = () => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (Object.keys(pendingSave.current).length === 0) return;
    const next = pendingSave.current;
    pendingSave.current = {};
    onSaveRef.current(next);
  };

  const queueSave = (patch: { title?: string; content?: Json }) => {
    pendingSave.current = { ...pendingSave.current, ...patch };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushSave, SAVE_DEBOUNCE_MS);
  };

  const handleContentChange = (nextContent: Json) => {
    if (!acceptingContentUpdates.current) return;
    const nextKey = serializeNoteContent(nextContent);
    if (nextKey === syncedContentKey.current) return;
    syncedContentKey.current = nextKey;
    onDraftChange({ content: nextContent });
    queueSave({ content: nextContent });
  };

  const syncEditorBaseline = (ed: { getJSON: () => unknown }) => {
    syncedContentKey.current = serializeNoteContent(ed.getJSON() as Json);
    acceptingContentUpdates.current = true;
  };

  const editor = useEditor({
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        blockquote: false,
        link: false,
        underline: false,
      }),
      Underline,
      Link.configure({ openOnClick: false, autolink: true }),
      Placeholder.configure({ placeholder: "Start writing…" }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Blockquote,
      TextStyle,
      Color,
      FontFamily,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight.configure({ multicolor: true }),
      LineHeight,
      CustomBullet,
    ],
    content: content as object,
    editorProps: {
      attributes: {
        class: "note-editor-content outline-none min-h-[50vh] px-6 py-4",
        spellcheck: "false",
        autocorrect: "off",
        autocapitalize: "off",
      },
    },
    onCreate: ({ editor: ed }) => {
      syncEditorBaseline(ed);
    },
    onUpdate: ({ editor: ed }) => {
      handleContentChange(ed.getJSON() as Json);
    },
  });

  // Establish editor baseline on first mount (onCreate can race with onUpdate).
  useEffect(() => {
    if (!editor || acceptingContentUpdates.current) return;
    syncEditorBaseline(editor);
  }, [editor]);

  // Reset local draft when switching notes, and sync newer remote edits when idle.
  useEffect(() => {
    if (lastNoteId.current !== noteId) {
      flushSave();
      lastNoteId.current = noteId;
      syncedTitle.current = title;
      syncedContentKey.current = serializeNoteContent(content);
      acceptingContentUpdates.current = false;
      setLocalTitle(title);
      editor?.commands.setContent((content ?? EMPTY_TIPTAP_DOC) as object, {
        emitUpdate: false,
      });
      if (editor) syncEditorBaseline(editor);
      return;
    }

    if (saveTimer.current !== null || Object.keys(pendingSave.current).length > 0) {
      return;
    }

    if (title !== syncedTitle.current) {
      syncedTitle.current = title;
      setLocalTitle(title);
    }

    const incomingContentKey = serializeNoteContent(content);
    if (editor && incomingContentKey !== syncedContentKey.current) {
      syncedContentKey.current = incomingContentKey;
      acceptingContentUpdates.current = false;
      editor.commands.setContent((content ?? EMPTY_TIPTAP_DOC) as object, {
        emitUpdate: false,
      });
      syncEditorBaseline(editor);
    }
  }, [noteId, title, content, editor]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [readOnly, editor]);

  useEffect(() => () => flushSave(), []);

  function handleTitleChange(nextTitle: string) {
    if (nextTitle === syncedTitle.current) return;
    syncedTitle.current = nextTitle;
    setLocalTitle(nextTitle);
    onDraftChange({ title: nextTitle });
    queueSave({ title: nextTitle });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {!readOnly && <NoteToolbar editor={editor} />}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <input
          type="text"
          value={localTitle}
          onChange={(e) => handleTitleChange(e.target.value)}
          readOnly={readOnly}
          placeholder="Title"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          className="w-full border-none bg-transparent px-6 pt-6 text-2xl font-bold outline-none"
          style={{
            color: "var(--foreground)",
            fontFamily: "var(--font-varela-round, 'Varela Round', sans-serif)",
          }}
        />
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
