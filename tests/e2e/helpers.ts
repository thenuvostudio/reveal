import { expect, type Page } from "@playwright/test";
import path from "node:path";

export const fixture = (name: string) => path.join(__dirname, "..", "fixtures", name);
export const CSV_A = fixture("cabin-on-the-peak.csv");
export const CSV_B = fixture("bead-notes.csv");
export const SAMPLE = fixture("library-sample.json"); // 2 folders, 3 books, tags x/y, one note, one edit (63 highlights)

/** Fake File System Access API so linking / auto-saving to a file can be tested without a native picker.
 *  `__fs.writes` records every completed write; set `__fs.failWrites = true` to make writing fail
 *  (as when the browser's permission has lapsed) and `__fs.openContent` to choose what "Open" returns. */
export async function installFakeFs(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as Record<string, unknown> & { __fs: { writes: { name: string; data: string }[]; perm: PermissionState; openContent: string; failWrites: boolean } };
    w.__fs = { writes: [], perm: "granted", openContent: "", failWrites: false };
    const make = (name: string, initial: string) => {
      let content = initial;
      return {
        name, kind: "file",
        async queryPermission() { return w.__fs.perm; },
        async requestPermission() { w.__fs.perm = "granted"; return "granted"; },
        async createWritable() {
          if (w.__fs.failWrites) throw new DOMException("Permission lapsed", "NotAllowedError");
          let buf = "";
          return { async write(d: string) { buf += d; }, async close() { content = buf; w.__fs.writes.push({ name, data: buf }); } };
        },
        async getFile() { return new File([content], name, { type: "application/json" }); },
      };
    };
    w.showSaveFilePicker = async () => make("reveal-library.json", "");
    w.showOpenFilePicker = async () => [make("mylib.json", w.__fs.openContent)];
  });
}
export const fsWrites = (page: Page) => page.evaluate(() => (window as unknown as { __fs: { writes: { name: string; data: string }[] } }).__fs.writes);

export async function open(page: Page) {
  await page.goto("/");
  await expect(page.locator("#top")).toBeVisible();
}

/** Starts with the sample library restored through the real Restore button. */
export async function seed(page: Page) {
  await open(page);
  await expect(page.locator("#welcome")).toBeVisible();
  await page.setInputFiles("#jsonInput", SAMPLE);
  await expect(page.locator(".page[data-pi]").first()).toBeVisible();
  await expect(page.locator(".slot[data-id]")).toHaveCount(63); // 63 pages on desktop; fewer on phones, which show two per scroll
}

/** Imports both sample CSVs with proper titles through the import dialog. */
export async function importBoth(page: Page) {
  await page.setInputFiles("#csvInput", [CSV_A, CSV_B]);
  await page.fill("input[data-i='0']", "峰頂小屋");
  await page.fill("input[data-i='1']", "串珠手記");
  await page.click(".modal [data-ok]");
  await dismissHop(page);
  await page.getByTestId("trunc-popup").locator("[data-ok]").click(); // both CSVs have highlights Readmoo cut short
  await expect(page.getByTestId("trunc-popup")).toHaveCount(0);
}

/** Records every message the import animation shows (so slow machines can't miss it). Call before importing. */
export async function recordHop(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __hop: string[] };
    w.__hop = [];
    new MutationObserver(() => {
      const m = document.querySelector("[data-testid=hop-msg]")?.textContent;
      if (m && w.__hop.at(-1) !== m) w.__hop.push(m);
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
}
export const hopMessages = (page: Page) => page.evaluate(() => (window as unknown as { __hop: string[] }).__hop);

export async function dismissHop(page: Page) {
  const hop = page.getByTestId("hop");
  await expect(hop).toBeVisible();
  await hop.click();
  await expect(hop).toBeHidden();
}

/** Read the app state (read-only debugging handle the app exposes). */
export function state<T>(page: Page, fn: string): Promise<T> {
  return page.evaluate(`(() => { const s = window.__reveal.getState(); return (${fn})(s); })()`) as Promise<T>;
}

export const pageCount = (page: Page) => page.locator(".page[data-pi]").count();
export const currentPageIndex = (page: Page) => page.evaluate(() => { const f = document.getElementById("feed")!; return Math.round(f.scrollTop / f.clientHeight); });

/** Clicks the first visible quote's text (selects it and shows its actions). */
export async function selectCurrentQuote(page: Page) {
  const i = await currentPageIndex(page);
  const q = page.locator(`.page[data-pi='${i}'] .quote`).first();
  await q.click();
  const qa = page.getByTestId("quote-actions");
  await expect(qa).toBeVisible();
  // Let the fade-in finish. Playwright retries a click on a moving element by scrolling it to the
  // viewport's edge, which would drag the snap-scrolling feed to another page and drop the selection.
  await qa.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
}

/** Opens the ruler by hovering the bookmark tab and returns the label under the needle. */
export async function openRuler(page: Page) {
  await page.hover("#bm");
  await expect(page.locator("#ruler")).toHaveClass(/open/);
}
export const rulerLabel = (page: Page) => page.locator("#tape .tick.cur .lb").textContent(); // textContent: some labels are shown in capitals by CSS
export const rulerLabels = (page: Page) => page.evaluate(() => {
  const ls = [...document.querySelectorAll("#tape .tick .lb")].map((e) => e.textContent || "");
  return [...new Set(ls)];
});

/* ---------- helpers shared by the feature specs ---------- */

/** Where the feed is, in pages. A whole number once scrolling has settled, a fraction while it is still moving. */
export const feedPosition = (page: Page) => page.evaluate(() => {
  const f = document.getElementById("feed")!;
  const r = f.scrollTop / f.clientHeight;
  return Math.abs(r - Math.round(r)) < 0.02 ? Math.round(r) : r;
});
/** Waits until the feed rests on page `i`. */
export async function expectPage(page: Page, i: number) {
  await expect.poll(() => feedPosition(page)).toBe(i);
}
/** Highlight ids on every page, in feed order (one array per page). */
export const feedIds = (page: Page) => page.evaluate(() =>
  [...document.querySelectorAll(".page[data-pi]")].map((p) => [...p.querySelectorAll<HTMLElement>(".slot[data-id]")].map((s) => s.dataset.id!)));
/**
 * Checks how `total` quotes are packed `n` to a page: a quote too long to share gets a page of its own
 * (class "solo"); every other page is full except the last (pages run on from one book into the next, and a solo
 * page waits for the page before it to fill), which only solo pages may follow. Pages that aren't full keep `n`
 * slots so quotes keep their size. Returns the pages' ids.
 */
export async function expectPacked(page: Page, n: number, total: number) {
  await expect.poll(async () => (await feedIds(page)).flat().length).toBe(total);
  const pages = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".page[data-pi]")].map((p) => ({
    ids: [...p.querySelectorAll<HTMLElement>(".slot[data-id]")].map((s) => s.dataset.id!),
    slots: p.querySelectorAll(".slot").length,
    solo: p.classList.contains("solo"),
  })));
  pages.forEach((p, i) => {
    if (p.solo || n === 1) { expect(p.ids).toHaveLength(1); return; }
    expect(p.slots).toBe(n);
    expect(p.ids.length).toBeLessThanOrEqual(n);
    if (p.ids.length < n) expect(pages.slice(i + 1).every((q) => q.solo), `page ${i} is part-full`).toBe(true);
  });
  return pages.map((p) => p.ids);
}
/** Highlight ids on the page the reader is on. */
export const currentIds = (page: Page) => page.evaluate(() => {
  const f = document.getElementById("feed")!;
  const p = f.children[Math.round(f.scrollTop / f.clientHeight)];
  return [...p.querySelectorAll<HTMLElement>(".slot[data-id]")].map((s) => s.dataset.id!);
});

export const toast = (page: Page) => page.getByTestId("toast");
export const dialog = (page: Page) => page.locator(".overlay .modal").last();

export async function openLibrary(page: Page) {
  await page.click("#brandBtn");
  await expect(page.locator("#library")).toHaveClass(/open/);
}
export async function openSettings(page: Page) {
  await page.click("#setBtn");
  await expect(page.locator("#settings")).toHaveClass(/open/);
}
/** Opens the Settings "Cursor" section, which starts collapsed. */
export async function openLook(page: Page) {
  const sec = page.getByTestId("look-section");
  if (!(await sec.evaluate((d) => (d as HTMLDetailsElement).open))) await sec.locator("summary").click();
  await expect(sec.locator(".curgrid")).toBeVisible();
}
export async function closeDrawer(page: Page) {
  await page.locator(".drawer.open [data-close]").click();
  await expect(page.locator(".drawer.open")).toHaveCount(0);
}
export const libRow = (page: Page, kind: "book" | "folder" | "tag", id: string) => page.locator(`#library .lrow[data-kind='${kind}'][data-id='${id}']`);

/** Opens one book / folder / tag through the Library drawer, as a reader would. */
export async function goTo(page: Page, kind: "book" | "folder" | "tag", id: string) {
  await openLibrary(page);
  await libRow(page, kind, id).locator(".t").click();
  await expect(page.locator("#library")).not.toHaveClass(/open/);
  expect(await state<string>(page, "s => s.mode.type + ':' + s.mode.id")).toBe(`${kind}:${id}`);
}
/** Clicks one item of a library row's ⋯ menu. */
export async function rowMenu(page: Page, kind: "book" | "folder" | "tag", id: string, label: string | RegExp) {
  await libRow(page, kind, id).locator("[data-more]").click();
  await page.getByTestId("row-menu").getByRole("menuitem", { name: label }).click();
}
/** Opens a book's background choices from its swatch in the Library (opening the Library if needed) and clicks one. */
export async function bookBg(page: Page, id: string, label: string | RegExp) {
  if (!(await page.locator("#library").evaluate((el) => el.classList.contains("open")))) await openLibrary(page);
  await libRow(page, "book", id).locator("[data-bgsw]").click();
  await page.getByTestId("row-menu").getByRole("menuitem", { name: label }).click();
}
/** Gives a book a picture through its swatch's “Upload image” / “Change image”. */
export async function uploadBookBg(page: Page, id: string, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), bookBg(page, id, /(Upload|Change) image/)]);
  await chooser.setFiles(file);
}
/** A button in the Library drawer's "Library file & backup" section. */
export const fileButton = (page: Page, label: string | RegExp) => page.locator("#fileSec .fbtns button").filter({ hasText: label });

/** The ruler label that matches the mode the app is in (Random, All and search are not on the ruler). */
export const modeLabel = (page: Page) => state<string>(page, `s => {
  const m = s.mode;
  if (m.type === "random" || m.type === "all") return m.type;
  if (m.type === "book") return s.lib.books.find(b => b.id === m.id).title;
  if (m.type === "folder") return s.lib.folders.find(f => f.id === m.id).name;
  if (m.type === "tag") return "#" + m.id;
  return "search";
}`);

/** The library as it is stored in IndexedDB right now (undefined before the first save). */
export const storedLibrary = <T = { books: unknown[]; highlights: unknown[]; folders: unknown[] }>(page: Page) => page.evaluate(() => new Promise<unknown>((resolve, reject) => {
  const r = indexedDB.open("readmoo-highlights", 1);
  r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("kv")) r.result.createObjectStore("kv"); };
  r.onerror = () => reject(r.error);
  r.onsuccess = () => {
    const q = r.result.transaction("kv").objectStore("kv").get("library");
    q.onsuccess = () => { r.result.close(); resolve(q.result); };
    q.onerror = () => { r.result.close(); reject(q.error); };
  };
})) as Promise<T | undefined>;
export const storedSettings = (page: Page) => page.evaluate(() => new Promise<unknown>((resolve, reject) => {
  const r = indexedDB.open("readmoo-highlights", 1);
  r.onerror = () => reject(r.error);
  r.onsuccess = () => {
    const q = r.result.transaction("kv").objectStore("kv").get("settings");
    q.onsuccess = () => { r.result.close(); resolve(q.result); };
    q.onerror = () => { r.result.close(); reject(q.error); };
  };
})) as Promise<Record<string, unknown> | undefined>;
