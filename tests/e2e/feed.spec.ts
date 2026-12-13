import { test, expect, type Page } from "@playwright/test";
import { closeDrawer, currentIds, expectPage, feedIds, goTo, openSettings, seed, selectCurrentQuote, state } from "./helpers";

const TITLES: Record<string, string> = { bA: "峰頂小屋", bB: "串珠手記", bC: "Book C" };
const bookOf = (id: string) => id.split("-")[0];

/** Does the quote on the current page fit inside its slot, at a size between the minimum and the setting? */
const fitOfCurrentPage = (page: Page) => page.evaluate(() => {
  const f = document.getElementById("feed")!;
  const p = f.children[Math.round(f.scrollTop / f.clientHeight)];
  return [...p.querySelectorAll<HTMLElement>(".slot[data-id]")].map((slot) => {
    const q = slot.querySelector<HTMLElement>(".quote")!, wrap = slot.querySelector<HTMLElement>(".qwrap")!;
    const s = slot.getBoundingClientRect(), w = wrap.getBoundingClientRect();
    return { font: parseFloat(getComputedStyle(q).fontSize), inside: w.top >= s.top - 1 && w.bottom <= s.bottom + 1 && w.left >= s.left - 1 && w.right <= s.right + 1, overflow: slot.scrollHeight - slot.clientHeight };
  });
});

test.describe("random mode", () => {
  test("is the mode the app starts in and takes turns between categories", async ({ page }) => {
    await seed(page);
    expect(await state<string>(page, "s => s.mode.type")).toBe("random");
    await expect(page.locator("#diceBtn")).toHaveClass(/on/);
    const books = (await feedIds(page)).map((ids) => bookOf(ids[0]));
    expect(books).toHaveLength(63);
    // three categories (two folders and one unfiled book): every round of three shows each of them once
    for (let r = 0; r < 3; r++) expect(new Set(books.slice(r * 3, r * 3 + 3)).size).toBe(3);
    // Book C runs out after 3 rounds; the two folders keep alternating for 22 more rounds (pages 9–52)…
    for (let i = 9; i < 52; i++) expect(books[i]).not.toBe(books[i + 1]);
    // …until the smaller folder runs out too and only the bigger one is left
    expect(new Set(books.slice(53))).toEqual(new Set(["bA"]));
    // every highlight is shown exactly once
    expect(new Set((await feedIds(page)).flat()).size).toBe(63);
  });
});

test.describe("quote fitting", () => {
  test("a short quote uses the full font size; a long one shrinks until it fits", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    const short = await fitOfCurrentPage(page);
    expect(short).toHaveLength(1);
    expect(short[0].font).toBe(72);
    expect(short[0].inside).toBe(true);

    // two long quotes on one page with the largest font: both must shrink, and still fit
    await openSettings(page);
    await page.click("#segN [data-v='2']");
    await page.locator("#fs").focus();
    await page.keyboard.press("End");
    await expect(page.locator("#fsLbl")).toHaveText("120px");
    await closeDrawer(page);
    await goTo(page, "book", "bA");
    await expect(page.locator(".page[data-pi]")).toHaveCount(18);
    for (let i = 0; i < 18; i += 3) {
      await page.evaluate((n) => { const f = document.getElementById("feed")!; f.scrollTop = n * f.clientHeight; }, i);
      await expectPage(page, i);
      await expect.poll(async () => (await fitOfCurrentPage(page)).every((f) => f.inside && f.overflow <= 0 && f.font < 120 && f.font >= 14), { message: `page ${i} fits` }).toBe(true);
    }
  });

  test("every page of the library fits at the default settings", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    for (let i = 0; i < 63; i += 6) {
      await page.evaluate((n) => { const f = document.getElementById("feed")!; f.scrollTop = n * f.clientHeight; }, i);
      await expectPage(page, i);
      await expect.poll(async () => (await fitOfCurrentPage(page)).every((f) => f.inside && f.font <= 72 && f.font >= 14)).toBe(true);
    }
  });
});

test.describe("keyboard paging", () => {
  test("↓ Space PageDown go forward, ↑ PageUp go back, End and Home jump", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    await expectPage(page, 0);
    await page.keyboard.press("ArrowDown"); await expectPage(page, 1);
    await page.keyboard.press("Space"); await expectPage(page, 2);
    await page.keyboard.press("PageDown"); await expectPage(page, 3);
    await page.keyboard.press("ArrowUp"); await expectPage(page, 2);
    await page.keyboard.press("PageUp"); await expectPage(page, 1);
    await page.keyboard.press("End"); await expectPage(page, 62);
    await page.keyboard.press("ArrowDown"); // already at the end: stays
    await page.waitForTimeout(300);
    await expectPage(page, 62);
    await page.keyboard.press("Home"); await expectPage(page, 0);
    await page.keyboard.press("ArrowUp"); // already at the start: stays
    await page.waitForTimeout(300);
    await expectPage(page, 0);
  });

  test("paging keys do nothing while a dialog is open or while typing", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await page.click("#search");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("End");
    await page.waitForTimeout(300);
    await expectPage(page, 0);
    await page.locator("#search").blur();
    await selectCurrentQuote(page);
    await page.click("[data-qa=note]");
    await page.keyboard.press("PageDown");
    await page.waitForTimeout(300);
    await expectPage(page, 0);
  });
});

test.describe("no blur between pages", () => {
  /** Watches every frame while the feed moves: was any quote blurred on the way? */
  const blurSeenWhilePaging = async (page: Page) => {
    await page.evaluate(() => {
      const w = window as unknown as { __blur: boolean; __watch: boolean };
      w.__blur = false; w.__watch = true;
      const tick = () => {
        const seen = (s: HTMLElement) => { const r = s.getBoundingClientRect(); return r.bottom > 1 && r.top < innerHeight - 1; };
        if ([...document.querySelectorAll<HTMLElement>(".slot[data-id]")].some((s) => seen(s) && s.style.filter.includes("blur"))) w.__blur = true;
        if (w.__watch) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.keyboard.press("ArrowDown");
    await expectPage(page, 1);
    return page.evaluate(() => { const w = window as unknown as { __blur: boolean; __watch: boolean }; w.__watch = false; return w.__blur; });
  };
  const restingStyles = (page: Page) => page.evaluate(() => {
    const f = document.getElementById("feed")!;
    const s = f.children[Math.round(f.scrollTop / f.clientHeight)].querySelector<HTMLElement>(".slot[data-id]")!;
    return { filter: s.style.filter, opacity: s.style.opacity };
  });

  test("quotes stay sharp while the page moves and at rest", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    expect(await restingStyles(page)).toEqual({ filter: "", opacity: "" });
    expect(await blurSeenWhilePaging(page)).toBe(false);
    expect(await restingStyles(page)).toEqual({ filter: "", opacity: "" });
  });
});

test.describe("page turns glide", () => {
  /** Records the feed's scroll position every frame until it rests on a page. */
  const track = (page: Page) => page.evaluate(() => new Promise<{ t: number; y: number; snap: string }[]>((done) => {
    const f = document.getElementById("feed")!, out: { t: number; y: number; snap: string }[] = [], t0 = performance.now();
    const tick = () => {
      out.push({ t: performance.now() - t0, y: f.scrollTop / f.clientHeight, snap: getComputedStyle(f).scrollSnapType });
      const last = out.slice(-8);
      if (out.length > 20 && last.every((p) => p.y === last[0].y) && Number.isInteger(last[0].y)) done(out); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));

  test("a key press eases to the next page over under a second, then snapping comes back", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    const [frames] = await Promise.all([track(page), page.keyboard.press("ArrowDown")]);
    await expectPage(page, 1);
    const moving = frames.filter((f) => f.y > 0.01 && f.y < 0.99);
    const took = moving.at(-1)!.t - moving[0].t;
    expect(took).toBeGreaterThan(500); // a glide, not a jump
    expect(took).toBeLessThan(1300);
    expect(moving.length).toBeGreaterThan(15); // many in-between frames
    // eased: slow at both ends, fastest in the middle
    const steps = moving.slice(1).map((f, i) => f.y - moving[i].y);
    const mid = Math.max(...steps.slice(steps.length / 3, (2 * steps.length) / 3));
    expect(steps[0]).toBeLessThan(mid);
    expect(steps.at(-1)!).toBeLessThan(mid);
    expect(frames.at(-1)!.snap).toContain("mandatory");
  });

  test("fast scrolling never shows a dark bar: pages are painted ahead, and the layer behind them is tinted to the coming page", async ({ page }) => {
    await seed(page); // random: pages from different books, so different colours
    // the browser may paint pages before they come on screen
    expect(await page.locator(".page[data-pi]").first().evaluate((el) => getComputedStyle(el).contentVisibility)).toBe("visible");
    const colours = () => page.evaluate(() => {
      const f = document.getElementById("feed")!, c = (i: number) => getComputedStyle(f.children[i]).backgroundColor;
      return { feed: getComputedStyle(document.getElementById("feedTint")!).backgroundColor, p0: c(0), p1: c(1), p2: c(2) };
    });
    const scrollTo = (pages: number) => page.evaluate(async (y) => {
      const f = document.getElementById("feed")!;
      f.style.scrollSnapType = "none"; // hold a position between two pages
      f.scrollTop = y * f.clientHeight;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }, pages);
    let c = await colours();
    expect(c.p0).not.toBe("rgba(0, 0, 0, 0)"); // every page has a solid tone under its gradient
    await scrollTo(0.3); // going down: page 1 is coming in from the bottom
    c = await colours();
    expect(c.feed).toBe(c.p1);
    await scrollTo(1.3);
    expect((await colours()).feed).toBe(c.p2);
    await scrollTo(0.7); // going up: page 0 is coming in from the top
    expect((await colours()).feed).toBe(c.p0);
  });

  test("in All, every page has the same background, whichever book its quotes come from", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    const pages = page.locator(".page[data-pi]");
    await expect(pages.first()).toHaveClass(/bg-all/);
    const bgs = await pages.evaluateAll((els) => els.map((el) => {
      const cs = getComputedStyle(el);
      return cs.backgroundImage + "|" + cs.backgroundColor + "|" + el.className.includes("bgb-");
    }));
    expect(bgs.length).toBeGreaterThan(3);
    expect(new Set(bgs).size).toBe(1);
    expect(bgs[0]).toContain("|false");
    await page.click("#diceBtn"); // other modes still show each book's own background
    expect(await page.locator(".page[data-pi][class*='bgb-']").count()).toBeGreaterThan(0);
  });

  test("pressing again mid-turn carries on to the page after", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    await page.keyboard.press("ArrowDown");
    await page.waitForTimeout(150);
    await page.keyboard.press("ArrowDown");
    await expectPage(page, 2);
    await expect.poll(() => page.evaluate(() => { const f = document.getElementById("feed")!; return f.scrollTop / f.clientHeight; })).toBe(2);
  });

  test("the wheel takes over from a turn at once", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    await page.keyboard.press("End");
    await page.waitForTimeout(100);
    await page.mouse.move(600, 400);
    await page.mouse.wheel(0, 10);
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.getElementById("feed")!).scrollSnapType)).toContain("mandatory");
    await page.waitForTimeout(400);
    const n = await page.locator(".page[data-pi]").count();
    expect(await page.evaluate(() => { const f = document.getElementById("feed")!; return Math.round(f.scrollTop / f.clientHeight); })).toBeLessThan(n - 1); // stopped short of the end
  });
});

test.describe("progress label", () => {
  test("shows the title of the book on screen and follows the reader", async ({ page }) => {
    await seed(page);
    const progress = page.getByTestId("progress");
    // random: whatever book the first page is from
    await expect(progress).toHaveText(TITLES[bookOf((await currentIds(page))[0])]);
    await goTo(page, "book", "bC");
    await expect(progress).toHaveText("Book C");
    await page.click("#allBtn");
    const pages = await feedIds(page);
    await expect(progress).toHaveText(TITLES[bookOf(pages[0][0])]);
    await page.keyboard.press("End");
    await expectPage(page, 62);
    await expect(progress).toHaveText(TITLES[bookOf(pages[62][0])]);
    expect(bookOf(pages[0][0])).not.toBe(bookOf(pages[62][0]));
  });
});

test.describe("Ctrl+click a book's name", () => {
  const mode = (page: Page) => state<string>(page, "s => s.mode.type + ':' + s.mode.id");
  const bookOf = (page: Page, id: string) => state<string>(page, `s => s.lib.highlights.find(h => h.id === '${id}').bookId`);
  const nameOn = (page: Page, id: string) => page.locator(`.slot[data-id='${id}'] .attr .bk`);

  test("shows that book's highlights, starting at the one you were reading", async ({ page }) => {
    await seed(page);
    await page.keyboard.press("ArrowDown"); // somewhere in the random feed
    await expectPage(page, 1);
    const [id] = await currentIds(page);
    const book = await bookOf(page, id);
    await nameOn(page, id).click({ modifiers: ["Control"] });
    await expect.poll(() => mode(page)).toBe(`book:${book}`);
    await expect.poll(() => currentIds(page)).toContain(id); // still on the same highlight
    const all = (await feedIds(page)).flat();
    const inBook = await state<number>(page, `s => s.lib.highlights.filter(h => h.bookId === '${book}').length`);
    expect(all).toHaveLength(inBook);
    await expect(page.locator(".slot.sel")).toHaveCount(0); // it didn't select the quote
  });

  test("⌘+click does the same on a Mac; a plain click still just selects the quote", async ({ page }) => {
    await seed(page);
    const [id] = await currentIds(page);
    await nameOn(page, id).click();
    await expect(page.locator(`.slot[data-id='${id}']`)).toHaveClass(/sel/);
    expect(await mode(page)).toBe("random:null");
    await nameOn(page, id).click({ modifiers: ["Meta"] });
    await expect.poll(() => mode(page)).toBe(`book:${await bookOf(page, id)}`);
  });

  test("holding Ctrl underlines the book name under the pointer", async ({ page }) => {
    await seed(page);
    const [id] = await currentIds(page);
    const deco = () => nameOn(page, id).evaluate((el) => getComputedStyle(el).textDecorationLine);
    await nameOn(page, id).hover();
    expect(await deco()).toBe("none");
    await page.keyboard.down("Control");
    await expect.poll(deco).toBe("underline");
    await page.keyboard.up("Control");
    await expect.poll(deco).toBe("none");
  });
});

test.describe("selecting a quote", () => {
  test("a click shows its actions, a second click or a click elsewhere hides them", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    const qa = page.getByTestId("quote-actions");
    await expect(qa).toHaveCount(0);
    await selectCurrentQuote(page);
    await expect(page.locator(".slot.sel")).toHaveAttribute("data-id", "bC-2");
    for (const a of ["edit", "note", "tag", "copy", "del"]) await expect(qa.locator(`[data-qa=${a}]`)).toBeVisible();
    await page.locator(".slot.sel .quote").click();
    await expect(qa).toHaveCount(0);
    await selectCurrentQuote(page);
    await page.mouse.click(30, 450); // the page's margin
    await expect(qa).toHaveCount(0);
  });

  test("Esc deselects, and so does going to another page", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    const qa = page.getByTestId("quote-actions");
    await selectCurrentQuote(page);
    await page.keyboard.press("Escape");
    await expect(qa).toHaveCount(0);
    await selectCurrentQuote(page);
    await page.keyboard.press("ArrowDown");
    await expectPage(page, 1);
    await expect(qa).toHaveCount(0);
    await expect(page.locator(".slot.sel")).toHaveCount(0);
  });

  test("the attribution line shows book, folder, chapter, date and markers", async ({ page }) => {
    await seed(page);
    await page.fill("#search", "EDITED");
    await expect(page.locator(".page[data-pi]")).toHaveCount(1);
    const attr = page.locator(".slot[data-id='bA-3'] .attr");
    await expect(attr.locator(".bk")).toHaveText("峰頂小屋");
    await expect(attr).toContainText("自然觀察");
    await expect(attr).toContainText("Ch. 19");
    await expect(attr).toContainText("2024-04-10");
    await expect(attr).toContainText("edited");
    await page.fill("#search", "my note on A2");
    await expect(page.locator(".slot[data-id='bA-2'] .attr .has-note")).toBeVisible();
  });
});

test.describe("empty results", () => {
  test("a search that matches nothing says so, Esc goes back", async ({ page }) => {
    await seed(page);
    await page.fill("#search", "zzzqqq");
    const msg = page.locator(".empty-msg");
    await expect(msg).toContainText("No highlights match “zzzqqq”");
    await expect(msg).toContainText("Press Esc to go back.");
    await expect(page.locator(".page[data-pi]")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(msg).toHaveCount(0);
    await expect(page.locator(".page[data-pi]")).toHaveCount(63);
  });
});
