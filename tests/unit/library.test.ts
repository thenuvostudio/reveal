import { describe, expect, it } from "vitest";
import { isReadmooCut, looksTruncated, TRUNC_TAG } from "@/lib/text";
import { deleteFolder, emptyLib, importRows, mergeLib, moveItem, newCount, previewImport, renameBook, renameTag, removeTag, validateLib, booksUnder } from "@/lib/library";
import type { CsvRow, Library } from "@/lib/types";

const rows = (n: number, prefix = "q"): CsvRow[] => Array.from({ length: n }, (_, i) => ({ chapter: String(1 + (i % 3)), date: `2025-01-0${1 + (i % 9)}`, text: `${prefix} ${i}`, readmooNote: "" }));

describe("importRows", () => {
  it("creates the book, then skips duplicates on re-import", () => {
    const lib = emptyLib();
    expect(importRows(lib, "Book", rows(5))).toMatchObject({ added: 5, dup: 0 });
    expect(newCount(lib, "Book", rows(7))).toBe(2);
    expect(importRows(lib, "Book", rows(7))).toMatchObject({ added: 2, dup: 5 });
    expect(lib.books).toHaveLength(1);
    expect(lib.highlights).toHaveLength(7);
  });
  it("counts a row the file lists twice as a repeat, not as already in the library", () => {
    const lib = emptyLib();
    const twice = [...rows(3), rows(3)[1]];
    expect(previewImport(lib, "Book", twice)).toEqual({ fresh: 3, inLibrary: 0, repeat: 1 });
    expect(importRows(lib, "Book", twice)).toMatchObject({ added: 3, dup: 0, repeat: 1 });
    expect(lib.highlights).toHaveLength(3);
  });
  it("counts a second file of the same book in one import as repeats, and keeps real duplicates apart", () => {
    const lib = emptyLib();
    importRows(lib, "Book", rows(2));
    const batch = new Set<string>();
    expect(importRows(lib, "Book", rows(4), null, batch)).toMatchObject({ added: 2, dup: 2, repeat: 0 });
    expect(importRows(lib, "Book", rows(5), null, batch)).toMatchObject({ added: 1, dup: 2, repeat: 2 });
    // the preview agrees, given the earlier file's rows
    const lib2 = emptyLib();
    importRows(lib2, "Book", rows(2));
    expect(previewImport(lib2, "Book", rows(5), rows(4))).toEqual({ fresh: 1, inLibrary: 2, repeat: 2 });
  });
  it("tags highlights Readmoo cut short (exactly 150 characters, then ...), and only those", () => {
    const lib = emptyLib();
    const cut = "字".repeat(150) + "...";
    const r = importRows(lib, "B", [
      { chapter: "1", date: "2025-01-01", text: cut, readmooNote: "" },
      { chapter: "1", date: "2025-01-02", text: "短句……", readmooNote: "" }, // a real ellipsis in the book
      { chapter: "1", date: "2025-01-03", text: "字".repeat(149) + "...", readmooNote: "" }, // one short of Readmoo's cut
    ]);
    expect(r).toMatchObject({ added: 3, cut: 1 });
    expect(lib.highlights.map((h) => h.tags)).toEqual([[TRUNC_TAG], [], []]);
    // re-importing the same file adds nothing and doesn't tag again
    expect(importRows(lib, "B", [{ chapter: "1", date: "2025-01-01", text: cut, readmooNote: "" }])).toMatchObject({ added: 0, cut: 0 });
    expect(lib.highlights[0].tags).toEqual([TRUNC_TAG]);
  });
  it("never touches the user's edits, notes or tags, but refreshes Readmoo's note", () => {
    const lib = emptyLib();
    importRows(lib, "B", rows(1));
    Object.assign(lib.highlights[0], { note: "mine", tags: ["t"], html: "<b>x</b>", plain: "x" });
    importRows(lib, "B", [{ ...rows(1)[0], readmooNote: "new readmoo note" }]);
    expect(lib.highlights[0]).toMatchObject({ note: "mine", tags: ["t"], html: "<b>x</b>", readmooNote: "new readmoo note" });
  });
  it("puts new books into the chosen folder", () => {
    const lib = emptyLib();
    lib.folders.push({ id: "f", name: "F", parentId: null });
    importRows(lib, "B", rows(1), "f");
    expect(lib.books[0].folderId).toBe("f");
  });
});

describe("book, tag and folder edits", () => {
  it("renaming onto an existing title merges without duplicates", () => {
    const lib = emptyLib();
    importRows(lib, "A", rows(3));
    const b = importRows(lib, "B", rows(4)).bookId;
    const survivor = renameBook(lib, b, "A");
    expect(lib.books).toHaveLength(1);
    expect(survivor).toBe(lib.books[0].id);
    expect(lib.highlights).toHaveLength(4);
  });
  it("renames and removes tags", () => {
    const lib = emptyLib();
    importRows(lib, "A", rows(2));
    lib.highlights[0].tags = ["a", "b"]; lib.highlights[1].tags = ["b"];
    renameTag(lib, "b", "a");
    expect(lib.highlights[0].tags).toEqual(["a"]);
    removeTag(lib, "a");
    expect(lib.highlights.every((h) => h.tags.length === 0)).toBe(true);
  });
  it("blocks moving a folder inside itself and moves contents up on delete", () => {
    const lib: Library = emptyLib();
    lib.folders.push({ id: "p", name: "P", parentId: null }, { id: "c", name: "C", parentId: "p" });
    importRows(lib, "B", rows(2), "c");
    expect(moveItem(lib, "folder", "p", "c")).toBe(false);
    expect(moveItem(lib, "folder", "c", null)).toBe(true);
    expect(moveItem(lib, "folder", "c", "p")).toBe(true);
    expect(booksUnder(lib, "p")).toHaveLength(1);
    deleteFolder(lib, "c");
    expect(lib.books[0].folderId).toBe("p");
    expect(lib.highlights).toHaveLength(2);
  });
});

describe("validateLib & merge", () => {
  it("repairs missing fields, broken references and strips unsafe html", () => {
    const lib = validateLib({
      books: [{ id: "b", title: "B", folderId: "missing" }],
      folders: [{ id: "f", name: "F", parentId: "gone" }],
      highlights: [{ id: "h", bookId: "b", text: "t", html: '<b>ok</b><img src=x onerror=alert(1)><script>x</script><mark class="hl-pink">p</mark>' }],
    });
    expect(lib.books[0].folderId).toBeNull();
    expect(lib.folders[0].parentId).toBeNull();
    expect(lib.highlights[0]).toMatchObject({ tags: [], note: "", readmooNote: "" });
    expect(lib.highlights[0].html).toBe('<b>ok</b>&lt;img src=x onerror=alert(1)&gt;&lt;script&gt;x&lt;/script&gt;<mark class="hl-pink">p</mark>');
  });
  it("drops the colour and image folders used to have; books keep theirs", () => {
    const lib = validateLib({
      books: [{ id: "b", title: "B", folderId: "f", bgSeed: "s", bgImage: "data:image/jpeg;base64,BB" }],
      folders: [{ id: "f", name: "F", parentId: null, bgSeed: "x", bgImage: "data:image/jpeg;base64,AA" }],
      highlights: [],
    });
    expect(lib.folders[0]).toEqual({ id: "f", name: "F", parentId: null });
    expect(lib.books[0]).toMatchObject({ bgSeed: "s", bgImage: "data:image/jpeg;base64,BB" });
  });
  it("keeps a folder colour the reader picked, as #rrggbb, and drops anything else", () => {
    const lib = validateLib({
      folders: [{ id: "a", name: "A", parentId: null, color: "#7B2F33" }, { id: "b", name: "B", parentId: null, color: "red;}body{x:y" }, { id: "c", name: "C", parentId: null, color: "#abc" }],
      books: [], highlights: [],
    });
    expect(lib.folders.map((f) => f.color)).toEqual(["#7b2f33", undefined, "#aabbcc"]);
  });
  it("merging carries a folder's colour over, without replacing one already picked", () => {
    const lib = validateLib({ folders: [{ id: "a", name: "A", parentId: null }, { id: "b", name: "B", parentId: null, color: "#111111" }], books: [], highlights: [] });
    mergeLib(lib, validateLib({ folders: [{ id: "x", name: "A", parentId: null, color: "#222222" }, { id: "y", name: "B", parentId: null, color: "#333333" }, { id: "z", name: "New", parentId: null, color: "#444444" }], books: [], highlights: [] }));
    expect(lib.folders.map((f) => [f.name, f.color])).toEqual([["A", "#222222"], ["B", "#111111"], ["New", "#444444"]]);
  });
  it("rejects files that aren't libraries", () => {
    expect(() => validateLib({ hello: 1 })).toThrow();
    expect(() => validateLib(null)).toThrow();
    expect(() => validateLib([1, 2])).toThrow();
  });
  it("keeps only inlined pictures as book backgrounds, so a backup can't load outside images or add CSS", () => {
    const img = (bgImage: unknown) => validateLib({ books: [{ id: "b", title: "B", bgImage }], highlights: [] }).books[0].bgImage;
    expect(img("data:image/png;base64,iVBORw0KGgo=")).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(img("https://tracker.example/pixel.png")).toBeUndefined();
    expect(img("data:image/jpeg;base64,AA\r);}body{background:red}")).toBeUndefined();
    expect(img("data:image/svg+xml;base64,PHN2Zz4=")).toBeUndefined(); // SVG can carry its own references
    expect(img(42)).toBeUndefined();
  });
  it("turns wrongly typed fields into safe values instead of crashing later", () => {
    const lib = validateLib({
      folders: [{ id: "f", name: { x: 1 }, parentId: "f" }, "junk"],
      books: [{ id: 7, title: ["T"], folderId: "f" }, { title: "no id" }, null],
      highlights: [
        { id: "h", bookId: 7, text: 123, note: { x: 1 }, tags: ["ok", { x: 1 }, 5, "", "ok"], order: "9", chapter: null, html: 5 },
        { id: "h", bookId: "7", text: "duplicate id gets a new one" },
        "junk",
      ],
    });
    expect(lib.folders).toEqual([{ id: "f", name: "", parentId: null }]); // can't be its own parent
    expect(lib.books).toEqual([{ id: "7", title: "Untitled book", folderId: "f" }]);
    expect(lib.highlights).toHaveLength(2);
    expect(lib.highlights[0]).toEqual({ id: "h", bookId: "7", chapter: "", date: "", text: "123", readmooNote: "", note: "", tags: ["ok"] });
    expect(lib.highlights[1].id).not.toBe("h");
  });
  it("merging the same backup twice adds nothing", () => {
    const lib = emptyLib();
    lib.folders.push({ id: "f", name: "F", parentId: null });
    importRows(lib, "A", rows(3), "f");
    lib.highlights[0].tags = ["x"];
    const copy = JSON.parse(JSON.stringify(lib));
    mergeLib(lib, copy);
    mergeLib(lib, JSON.parse(JSON.stringify(copy)));
    expect(lib.highlights).toHaveLength(3);
    expect(lib.books).toHaveLength(1);
    expect(lib.folders).toHaveLength(1);
    expect(lib.highlights[0].tags).toEqual(["x"]);
  });
});

describe("Readmoo's cut", () => {
  const h = (text: string, edited?: string) => ({ id: "h", bookId: "b", chapter: "", date: "", text, readmooNote: "", note: "", tags: [], ...(edited !== undefined ? { html: edited, plain: edited } : {}) });
  it("is exactly 150 characters followed by three dots, counting characters not bytes", () => {
    expect(isReadmooCut("a".repeat(150) + "...")).toBe(true);
    expect(isReadmooCut("😀".repeat(150) + "...")).toBe(true); // emoji count as one character each
    expect(isReadmooCut("a".repeat(151) + "...")).toBe(false);
    expect(isReadmooCut("a".repeat(150) + "…")).toBe(false); // Readmoo uses three dots, not the … character
    expect(isReadmooCut("The end...")).toBe(false);
  });
  it("the label shows until the reader edits in the full text", () => {
    const cut = "字".repeat(150) + "...";
    expect(looksTruncated(h(cut))).toBe(true);
    expect(looksTruncated(h(cut, "字".repeat(150) + "...更多"))).toBe(false); // completed by an edit
    expect(looksTruncated(h(cut, "字".repeat(20) + "…"))).toBe(true); // edited but still ends cut off
    expect(looksTruncated(h("他停了下來……"))).toBe(false); // the book's own ellipsis
  });
});
