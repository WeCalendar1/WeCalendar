import { describe, expect, it } from "vitest";
import {
  DEFAULT_FOLDER_COLOR,
  FOLDER_COLOR_PALETTE,
  bulkMoveFolderOptions,
  canMoveNoteToFolder,
  filterNotes,
  filterNotesByTags,
  foldersForNote,
  folderNameForNote,
  folderBadgeStyle,
  normalizeFolderColor,
  notePatchBumpsUpdatedAt,
  filterNoOpNotePatch,
  isEmptyNotePatch,
  noteContentsEqual,
  serializeNoteContent,
  noteShowsPrivateLock,
  noteIdsForDrag,
  notePreviewText,
  noteTitle,
  mergeIncomingNotes,
  readNoteDragIds,
  searchNotes,
  sortNotesForList,
  type Note,
  type NoteFolder,
  NOTE_DRAG_IDS_MIME,
  NOTE_DRAG_MIME,
} from "./notes";

const baseNote = (overrides: Partial<Note> = {}): Note => ({
  id: "n1",
  group_id: "g1",
  folder_id: null,
  event_id: null,
  place_id: null,
  linked_date: null,
  title: "",
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }] },
  content_format: "tiptap",
  visibility: "shared",
  is_pinned: false,
  sort_order: 0,
  created_by: "u1",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-02T00:00:00Z",
  ...overrides,
});

describe("notePreviewText", () => {
  it("extracts plain text from tiptap doc", () => {
    expect(notePreviewText(baseNote().content)).toBe("Hello world");
  });
});

describe("noteTitle", () => {
  it("uses title when set", () => {
    expect(noteTitle(baseNote({ title: "My Note" }))).toBe("My Note");
  });

  it("falls back to preview", () => {
    expect(noteTitle(baseNote())).toBe("Hello world");
  });
});

describe("filterNotes", () => {
  const notes = [
    baseNote({ id: "a", visibility: "shared", is_pinned: true }),
    baseNote({ id: "b", visibility: "private", is_pinned: false }),
    baseNote({ id: "c", visibility: "shared", folder_id: "f1" }),
  ];

  it("filters pinned", () => {
    expect(filterNotes(notes, { type: "pinned" }).map((n) => n.id)).toEqual(["a"]);
  });

  it("filters private", () => {
    expect(filterNotes(notes, { type: "private" }).map((n) => n.id)).toEqual(["b"]);
  });

  it("filters folder", () => {
    expect(filterNotes(notes, { type: "folder", folderId: "f1" }).map((n) => n.id)).toEqual(["c"]);
  });
});

describe("noteIdsForDrag", () => {
  it("drags all selected notes when dragging a selected note in selection mode", () => {
    const selected = new Set(["a", "b"]);
    expect(noteIdsForDrag("a", true, selected)).toEqual(["a", "b"]);
  });

  it("drags only the note when it is not selected", () => {
    const selected = new Set(["b"]);
    expect(noteIdsForDrag("a", true, selected)).toEqual(["a"]);
  });

  it("drags a single note outside selection mode", () => {
    const selected = new Set(["a", "b"]);
    expect(noteIdsForDrag("c", false, selected)).toEqual(["c"]);
  });
});

describe("readNoteDragIds", () => {
  it("reads bulk ids from drag data", () => {
    const dataTransfer = {
      getData: (type: string) =>
        type === NOTE_DRAG_IDS_MIME ? '["a","b","a"]' : type === NOTE_DRAG_MIME ? "a" : "",
    } as DataTransfer;

    expect(readNoteDragIds(dataTransfer)).toEqual(["a", "b"]);
  });

  it("falls back to single id payload", () => {
    const dataTransfer = {
      getData: (type: string) => (type === NOTE_DRAG_MIME ? "note-1" : ""),
    } as DataTransfer;

    expect(readNoteDragIds(dataTransfer)).toEqual(["note-1"]);
  });

  it("uses fallback ids when drag data is empty", () => {
    const dataTransfer = {
      getData: () => "",
    } as DataTransfer;

    expect(readNoteDragIds(dataTransfer, ["fallback"])).toEqual(["fallback"]);
  });
});

describe("searchNotes", () => {
  it("matches title and body", () => {
    const notes = [
      baseNote({ id: "a", title: "Grocery list" }),
      baseNote({ id: "b", title: "", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "reservation code" }] }] } }),
    ];
    expect(searchNotes(notes, "grocery").map((n) => n.id)).toEqual(["a"]);
    expect(searchNotes(notes, "reservation").map((n) => n.id)).toEqual(["b"]);
  });
});

describe("sortNotesForList", () => {
  it("pins first then by updated_at", () => {
    const notes = [
      baseNote({ id: "a", is_pinned: false, updated_at: "2026-01-03T00:00:00Z" }),
      baseNote({ id: "b", is_pinned: true, updated_at: "2026-01-01T00:00:00Z" }),
      baseNote({ id: "c", is_pinned: false, updated_at: "2026-01-02T00:00:00Z" }),
    ];
    expect(sortNotesForList(notes).map((n) => n.id)).toEqual(["b", "a", "c"]);
  });

  it("sorts by title ascending", () => {
    const notes = [
      baseNote({ id: "b", title: "Bravo" }),
      baseNote({ id: "a", title: "Alpha" }),
    ];
    expect(sortNotesForList(notes, "title-asc").map((n) => n.id)).toEqual(["a", "b"]);
  });

  it("sorts by created date newest first", () => {
    const notes = [
      baseNote({ id: "old", created_at: "2026-01-01T00:00:00Z" }),
      baseNote({ id: "new", created_at: "2026-01-03T00:00:00Z" }),
    ];
    expect(sortNotesForList(notes, "created-newest").map((n) => n.id)).toEqual(["new", "old"]);
  });

  it("sorts by updated date oldest first", () => {
    const notes = [
      baseNote({ id: "new", updated_at: "2026-01-03T00:00:00Z" }),
      baseNote({ id: "old", updated_at: "2026-01-01T00:00:00Z" }),
    ];
    expect(sortNotesForList(notes, "updated-oldest").map((n) => n.id)).toEqual(["old", "new"]);
  });

  it("sorts by character count descending", () => {
    const notes = [
      baseNote({ id: "short", title: "Hi" }),
      baseNote({
        id: "long",
        title: "Hello",
        content: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "extra body text" }] }],
        },
      }),
    ];
    expect(sortNotesForList(notes, "length-desc").map((n) => n.id)).toEqual(["long", "short"]);
  });
});

const baseFolder = (overrides: Partial<NoteFolder> = {}): NoteFolder => ({
  id: "f1",
  group_id: "g1",
  name: "Planning",
  color: "#80868B",
  visibility: "shared",
  sort_order: 0,
  created_by: "u1",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  ...overrides,
});

describe("foldersForNote", () => {
  it("returns folders matching note visibility", () => {
    const folders = [
      baseFolder({ id: "s1", visibility: "shared" }),
      baseFolder({ id: "p1", visibility: "private" }),
    ];
    expect(foldersForNote(baseNote({ visibility: "shared" }), folders).map((f) => f.id)).toEqual([
      "s1",
    ]);
  });
});

describe("canMoveNoteToFolder", () => {
  it("allows matching visibility only", () => {
    expect(canMoveNoteToFolder(baseNote({ visibility: "shared" }), baseFolder())).toBe(true);
    expect(
      canMoveNoteToFolder(baseNote({ visibility: "private" }), baseFolder({ visibility: "private" })),
    ).toBe(true);
    expect(canMoveNoteToFolder(baseNote({ visibility: "private" }), baseFolder())).toBe(false);
  });
});

describe("bulkMoveFolderOptions", () => {
  const folders = [
    baseFolder({ id: "s1", visibility: "shared" }),
    baseFolder({ id: "p1", visibility: "private" }),
  ];

  it("returns shared folders for shared notes", () => {
    const result = bulkMoveFolderOptions(
      [baseNote({ visibility: "shared" }), baseNote({ id: "n2", visibility: "shared" })],
      folders,
    );
    expect(result).toEqual({ ok: true, visibility: "shared", folders: [folders[0]] });
  });

  it("rejects mixed visibility", () => {
    expect(
      bulkMoveFolderOptions(
        [baseNote({ visibility: "shared" }), baseNote({ id: "n2", visibility: "private" })],
        folders,
      ),
    ).toEqual({ ok: false, reason: "mixed-visibility" });
  });

  it("rejects empty selection", () => {
    expect(bulkMoveFolderOptions([], folders)).toEqual({ ok: false, reason: "empty" });
  });
});

describe("folderNameForNote", () => {
  it("returns folder name when assigned", () => {
    const folders = [baseFolder({ id: "f9", name: "Trips" })];
    expect(folderNameForNote(baseNote({ folder_id: "f9" }), folders)).toBe("Trips");
  });
});

describe("normalizeFolderColor", () => {
  it("returns palette color or default", () => {
    expect(normalizeFolderColor("#4A86E8")).toBe("#4A86E8");
    expect(normalizeFolderColor("#bad")).toBe(DEFAULT_FOLDER_COLOR);
    expect(normalizeFolderColor(null)).toBe(DEFAULT_FOLDER_COLOR);
    expect(FOLDER_COLOR_PALETTE).toHaveLength(12);
  });
});

describe("noteShowsPrivateLock", () => {
  it("is true for private notes or notes in private folders", () => {
    const folders = [
      baseFolder({ id: "pf", visibility: "private" }),
      baseFolder({ id: "sf", visibility: "shared" }),
    ];
    expect(noteShowsPrivateLock(baseNote({ visibility: "private" }), folders)).toBe(true);
    expect(
      noteShowsPrivateLock(baseNote({ visibility: "shared", folder_id: "pf" }), folders),
    ).toBe(true);
    expect(
      noteShowsPrivateLock(baseNote({ visibility: "shared", folder_id: "sf" }), folders),
    ).toBe(false);
  });
});

describe("folderBadgeStyle", () => {
  it("uses folder color for badge styling", () => {
    const style = folderBadgeStyle("#4A86E8");
    expect(style.color).toBe("#4A86E8");
    expect(style.background).toBe("#4A86E822");
  });
});

describe("notePatchBumpsUpdatedAt", () => {
  it("is true only for title or content changes", () => {
    expect(notePatchBumpsUpdatedAt({ folder_id: "f1" })).toBe(false);
    expect(notePatchBumpsUpdatedAt({ is_pinned: true })).toBe(false);
    expect(notePatchBumpsUpdatedAt({ title: "Hi" })).toBe(true);
    expect(notePatchBumpsUpdatedAt({ content: { type: "doc", content: [] } })).toBe(true);
  });
});

describe("filterNoOpNotePatch", () => {
  it("drops unchanged title and content", () => {
    const note = baseNote({
      title: "Hello",
      content: { type: "doc", content: [] },
    });
    expect(
      isEmptyNotePatch(filterNoOpNotePatch(note, { title: "Hello", content: { type: "doc", content: [] } })),
    ).toBe(true);
    expect(filterNoOpNotePatch(note, { title: "Changed" })).toEqual({ title: "Changed" });
  });

  it("compares content by serialized JSON", () => {
    const note = baseNote({ content: { type: "doc", content: [] } });
    expect(noteContentsEqual(note.content, { type: "doc", content: [] })).toBe(true);
    expect(serializeNoteContent(note.content)).toBe('{"type":"doc","content":[]}');
  });
});

describe("filterNotesByTags", () => {
  const noteUnlinked = baseNote({ id: "n1", event_id: null });
  const noteWithEvent1 = baseNote({ id: "n2", event_id: "e1" });
  const noteWithEvent2 = baseNote({ id: "n3", event_id: "e2" });
  const allNotes = [noteUnlinked, noteWithEvent1, noteWithEvent2];

  const eventTags = [
    { event_id: "e1", tag_id: "tag-work" },
    { event_id: "e1", tag_id: "tag-urgent" },
    { event_id: "e2", tag_id: "tag-personal" },
  ];

  it("returns all notes when activeTagIds is empty", () => {
    expect(filterNotesByTags(allNotes, [], eventTags)).toEqual(allNotes);
  });

  it("includes unlinked notes and notes whose linked events match active tags", () => {
    const result = filterNotesByTags(allNotes, ["tag-work"], eventTags);
    expect(result.map((n) => n.id)).toEqual(["n1", "n2"]);
  });

  it("filters notes when matching a different tag", () => {
    const result = filterNotesByTags(allNotes, ["tag-personal"], eventTags);
    expect(result.map((n) => n.id)).toEqual(["n1", "n3"]);
  });

  it("filters out notes whose linked event tags do not match any active tags", () => {
    const result = filterNotesByTags(allNotes, ["tag-other"], eventTags);
    // Unlinked note still passes, but event-linked notes without the tag are excluded
    expect(result.map((n) => n.id)).toEqual(["n1"]);
  });
});

describe("mergeIncomingNotes", () => {
  const older = baseNote({
    id: "n1",
    title: "local draft",
    updated_at: "2026-12-17T22:46:00.000Z",
  });
  const newer = baseNote({
    id: "n1",
    title: "from other user",
    updated_at: "2026-12-17T22:47:00.000Z",
  });

  it("takes the refetch when no note is open", () => {
    expect(mergeIncomingNotes([older], [newer], null)).toEqual([newer]);
  });

  it("takes a newer server row even if that note is open", () => {
    expect(mergeIncomingNotes([older], [newer], "n1")).toEqual([newer]);
  });

  it("keeps local title and content when the open note is not older than the server", () => {
    const incoming = [newer];
    const prev = [
      baseNote({
        id: "n1",
        title: "typing",
        content: { type: "doc", content: [] },
        updated_at: newer.updated_at,
      }),
    ];
    expect(mergeIncomingNotes(prev, incoming, "n1")).toEqual([
      { ...newer, title: "typing", content: { type: "doc", content: [] } },
    ]);
  });

  it("keeps local title and content while a local draft or save is in flight even if the server row is newer", () => {
    const prev = [
      baseNote({
        id: "n1",
        title: "Hello world",
        content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "still typing" }] }] },
        updated_at: "2026-12-17T22:46:00.000Z",
      }),
    ];
    const echoedOlderSave = [
      baseNote({
        id: "n1",
        title: "Hello",
        content: { type: "doc", content: [] },
        updated_at: "2026-12-17T22:47:00.000Z",
      }),
    ];
    expect(mergeIncomingNotes(prev, echoedOlderSave, "n1", true)).toEqual([
      {
        ...echoedOlderSave[0],
        title: "Hello world",
        content: prev[0].content,
      },
    ]);
  });
});
