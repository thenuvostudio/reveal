import { describe, expect, it } from "vitest";
import { buildPages, modeHighlights, modeValid, needsOwnPage, positionOf, quoteHeight, rulerItems, scopedHighlights, slotWeight, type Room } from "@/lib/feed";
import { emptyLib, importRows } from "@/lib/library";
import type { CsvRow, Filter, Mode, Settings } from "@/lib/types";

const S: Settings = { perScroll: 1, fontSize: 72, position: "random", cursor: "1", withinBook: "chapter", theme: "original", customPalettes: [], lang: "auto" };
const none: Filter = { folders: [], tags: [] };
const rows = (n: number, p: string): CsvRow[] => Array.from({ length: n }, (_, i) => ({ chapter: String(i + 1), date: "2025-01-01", text: `${p}${i}`, readmooNote: "" }));
function sample() {
  const lib = emptyLib();
  lib.folders.push({ id: "fA", name: "A", parentId: null }, { id: "fB", name: "B", parentId: null });
  importRows(lib, "Book A", rows(6, "a"), "fA");
  importRows(lib, "Book B", rows(4, "b"), "fB");
  importRows(lib, "Loose", rows(2, "c"));
  lib.highlights[0].tags = ["x"];
  lib.highlights[7].tags = ["x"];
  return lib;
}
const m = (type: Mode["type"], id: string | null = null, seed = 1): Mode => ({ type, id, seed });

describe("modeHighlights", () => {
  it("random takes turns between categories and includes everything once", () => {
    const lib = sample();
    const list = modeHighlights({ lib, mode: m("random", null, 42), filter: none, settings: S, query: "" });
    expect(list).toHaveLength(12);
    expect(new Set(list.map((h) => h.id)).size).toBe(12);
    const cat = (bookId: string) => lib.books.find((b) => b.id === bookId)!.folderId || "loose";
    const firstThree = new Set(list.slice(0, 3).map((h) => cat(h.bookId)));
    expect(firstThree.size).toBe(3);
  });
  it("same seed gives the same order; a new seed reshuffles", () => {
    const lib = sample();
    const a = modeHighlights({ lib, mode: m("random", null, 7), filter: none, settings: S, query: "" }).map((h) => h.id);
    const b = modeHighlights({ lib, mode: m("random", null, 7), filter: none, settings: S, query: "" }).map((h) => h.id);
    const c = modeHighlights({ lib, mode: m("random", null, 8), filter: none, settings: S, query: "" }).map((h) => h.id);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  it("book, folder, tag and search modes", () => {
    const lib = sample();
    const bookA = lib.books.find((b) => b.title === "Book A")!.id;
    expect(modeHighlights({ lib, mode: m("book", bookA), filter: none, settings: S, query: "" })).toHaveLength(6);
    expect(modeHighlights({ lib, mode: m("folder", "fB"), filter: none, settings: S, query: "" })).toHaveLength(4);
    expect(modeHighlights({ lib, mode: m("tag", "x"), filter: none, settings: S, query: "" })).toHaveLength(2);
    expect(modeHighlights({ lib, mode: m("search"), filter: none, settings: S, query: "b1" })).toHaveLength(1);
  });
  it("reading order within a book follows chapters", () => {
    const lib = sample();
    const bookA = lib.books.find((b) => b.title === "Book A")!.id;
    const ch = modeHighlights({ lib, mode: m("book", bookA), filter: none, settings: S, query: "" }).map((h) => +h.chapter);
    expect(ch).toEqual([...ch].sort((x, y) => x - y));
  });
});

describe("filter", () => {
  it("folders AND tags; ruler only lists what's inside", () => {
    const lib = sample();
    const f: Filter = { folders: ["fA"], tags: [] };
    expect(scopedHighlights(lib, f)).toHaveLength(6);
    expect(scopedHighlights(lib, { folders: ["fA"], tags: ["x"] })).toHaveLength(1);
    expect(scopedHighlights(lib, { folders: [], tags: ["x"] })).toHaveLength(2);
    const labels = rulerItems(lib, f).map((i) => i.label);
    expect(labels).toContain("Book A");
    expect(labels).not.toContain("Book B");
    expect(labels).not.toContain("Loose");
    expect(rulerItems(lib, none).map((i) => i.type)).toEqual(["folder", "book", "folder", "book", "book", "tag"]);
  });
  it("modes outside the filter are invalid", () => {
    const lib = sample();
    const bookB = lib.books.find((b) => b.title === "Book B")!.id;
    expect(modeValid(lib, m("book", bookB), none)).toBe(true);
    expect(modeValid(lib, m("book", bookB), { folders: ["fA"], tags: [] })).toBe(false);
    expect(modeValid(lib, m("tag", "nope"), none)).toBe(false);
  });
});

describe("pages & positions", () => {
  it("pages run on from one book into the next, so only the last page can be part-empty", () => {
    const lib = sample();
    const list = modeHighlights({ lib, mode: m("all"), filter: none, settings: S, query: "" });
    const pages = buildPages(list, 4);
    expect(pages.map((p) => p.items.length)).toEqual([4, 4, 4]);
    expect(pages.flatMap((p) => p.items)).toEqual(list); // nothing reordered
    expect(pages.some((p) => new Set(p.items.map((h) => h.bookId)).size > 1)).toBe(true); // a book's last quote shares with the next
    expect(pages.every((p) => p.bookId === p.items[0].bookId)).toBe(true); // a shared page takes the first book's colours
  });
  it("a quote always gets the same random position", () => {
    const lib = sample();
    const h = lib.highlights[3];
    expect(positionOf(h, "random")).toBe(positionOf(h, "random"));
    expect(positionOf(h, "left")).toBe("left");
  });
});

describe("long quotes", () => {
  const hl = (id: string, text: string, bookId = "b") => ({ id, bookId, chapter: "", date: "", text, readmooNote: "", note: "", tags: [] });
  const phone: Room = { width: 354, height: 520, readable: 15 }; // about a Pixel 7 at 3 to a page
  it("estimates height from line count: CJK is one em a character, Latin about half", () => {
    expect(quoteHeight("字".repeat(20), 20, 400)).toBeCloseTo(2 * 20 * 1.38); // 22 ems over 20 per line: 2 lines
    expect(quoteHeight("a".repeat(32), 20, 400)).toBeCloseTo(20 * 1.38); // 17.6 + 2 ems: one line
    expect(quoteHeight("一\n二\n三", 20, 400)).toBeCloseTo(3 * 20 * 1.38); // each line break starts a line
  });
  it("longer quotes get a bigger share of the page, up to a cap", () => {
    expect(slotWeight(hl("a", "字".repeat(300)))).toBeGreaterThan(slotWeight(hl("b", "字".repeat(30))));
    expect(slotWeight(hl("a", "字".repeat(5000)))).toBe(660);
  });
  it("a quote that can't share a page readably gets one of its own", () => {
    expect(needsOwnPage(hl("a", "字".repeat(60)), 3, phone)).toBe(false);
    expect(needsOwnPage(hl("a", "字".repeat(400)), 3, phone)).toBe(true);
    expect(needsOwnPage(hl("a", "字".repeat(400)), 1, phone)).toBe(false); // already alone
    expect(needsOwnPage(hl("a", "字".repeat(400)), 3, null)).toBe(false); // size unknown
  });
  it("a quote with a page of its own waits until the page before it is full", () => {
    const list = [hl("1", "短"), hl("2", "短"), hl("3", "字".repeat(400)), hl("4", "短"), hl("5", "短"), hl("6", "短"), hl("7", "短")];
    const pages = buildPages(list, 3, phone);
    expect(pages.map((p) => p.items.map((h) => h.id).join(""))).toEqual(["124", "3", "567"]);
    expect(pages.map((p) => !!p.solo)).toEqual([false, true, false]);
  });
  it("long quotes in a row all wait, in order, and one after a full page comes at once", () => {
    const long = (id: string) => hl(id, "字".repeat(900)); // too long to share even half a page
    const ids = (list: ReturnType<typeof hl>[]) => buildPages(list, 2, phone).map((p) => p.items.map((h) => h.id).join(""));
    expect(ids([hl("1", "短"), long("L1"), long("L2"), hl("2", "短"), hl("3", "短"), long("L3"), hl("4", "短")])).toEqual(["12", "L1", "L2", "34", "L3"]);
    expect(ids([hl("1", "短"), hl("2", "短"), long("L1"), hl("3", "短")])).toEqual(["12", "L1", "3"]);
  });
});
