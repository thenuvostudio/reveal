import { test, expect, type Page } from "@playwright/test";
import { dialog, expectPage, goTo, modeLabel, open, openLibrary, openRuler, rulerLabel, rulerLabels, seed, state, toast } from "./helpers";

const ruler = (page: Page) => page.locator("#ruler");
const isOpen = (page: Page) => expect(ruler(page)).toHaveClass(/open/);
const isClosed = (page: Page) => expect(ruler(page)).not.toHaveClass(/open/);

/** Counts every time the app loads another mode, so "only once" can be checked. */
async function recordModes(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __modes: string[]; __reveal: { subscribe(fn: (s: { mode: { type: string; id: string | null } }, p: { mode: unknown }) => void): void } };
    w.__modes = [];
    w.__reveal.subscribe((s, p) => { if (s.mode !== p.mode) w.__modes.push(s.mode.type + ":" + s.mode.id); });
  });
}
const modes = (page: Page) => page.evaluate(() => (window as unknown as { __modes: string[] }).__modes);
/** One click of the mouse wheel over the ruler (120 px, as Chrome reports one). */
const wheel = (page: Page, dir = 1) => page.mouse.wheel(0, 120 * dir);

test.describe("ruler contents", () => {
  test("lists folders with their books, loose books and tags, with counts; Random and All are not on it", async ({ page }) => {
    await seed(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    expect(labels).toHaveLength(7);
    expect([...labels].sort()).toEqual(["#x", "#y", "Book C", "串珠手記", "商店與市集", "峰頂小屋", "自然觀察"].sort());
    expect(labels.slice(-3)).toEqual(["Book C", "#x", "#y"]);
    expect(labels.some((l) => /random|all|隨機|全部/i.test(l))).toBe(false);
    await expect(page.locator("#tape .tick.random, #tape .tick.all")).toHaveCount(0);
    // each folder is followed by its book
    expect(labels[labels.indexOf("自然觀察") + 1]).toBe("峰頂小屋");
    expect(labels[labels.indexOf("商店與市集") + 1]).toBe("串珠手記");
    const count = (label: string) => page.locator("#tape .tick", { has: page.locator(".lb", { hasText: label }) }).first().locator(".ct").innerText();
    expect(await count("峰頂小屋")).toBe("35");
    expect(await count("商店與市集")).toBe("25");
    expect(await count("Book C")).toBe("3");
    expect(await count("#x")).toBe("3");
    expect(await count("#y")).toBe("1");
  });

  test("the needle sits on the book, folder or tag that is open, also after it changes elsewhere", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await openRuler(page);
    expect(await rulerLabel(page)).toBe("Book C");
    await page.mouse.move(700, 300);
    await isClosed(page);
    await goTo(page, "tag", "x");
    await page.hover("#bm", { position: { x: 30, y: 30 } }); // a different spot from where the mouse left the tab
    await isOpen(page);
    expect(await rulerLabel(page)).toBe("#x");
    await expect(page.locator("#tape .tick.cur")).toHaveCount(1);
  });

  test("in the random mix or in All, just looking at the ruler changes nothing", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    for (const btn of [null, "#allBtn"]) {
      if (btn) await page.click(btn);
      const before = await state<string>(page, "s => s.mode.type");
      await page.hover("#bm", { position: btn ? { x: 30, y: 30 } : { x: 54, y: 27 } });
      await isOpen(page);
      await page.waitForTimeout(600);
      await page.mouse.move(700, 300);
      await isClosed(page);
      expect(await state<string>(page, "s => s.mode.type")).toBe(before);
    }
    expect(await modes(page)).toEqual(["all:null"]); // only the All button itself
  });
});

test.describe("opening and closing", () => {
  test("nothing at the bottom of the screen blurs the scrolling feed behind it while the ruler is closed", async ({ page }) => {
    await seed(page);
    const blurring = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".bar, .bar *, .ruler, .ruler *")]
      .filter((el) => getComputedStyle(el).visibility === "visible" && getComputedStyle(el).backdropFilter !== "none")
      .map((el) => el.className));
    expect(blurring).toEqual([]); // the bookmark tab is a plain tint now
  });

  test("closed, the ruler is hidden for real, so its blurred backdrop never sits over the scrolling feed", async ({ page }) => {
    await seed(page);
    const ruler = page.locator(".ruler");
    const vis = () => ruler.evaluate((el) => getComputedStyle(el).visibility);
    expect(await vis()).toBe("hidden");
    await openRuler(page);
    expect(await vis()).toBe("visible");
    await page.keyboard.press("Escape");
    await expect(ruler).not.toHaveClass(/open/);
    await expect.poll(vis).toBe("hidden"); // once the fade-out is over
  });

  test("hovering the bookmark tab opens it; the book title hides", async ({ page }) => {
    await seed(page);
    await isClosed(page);
    await page.hover("#bm");
    await isOpen(page);
    await expect(ruler(page)).toHaveClass(/engaged/);
    await expect(page.locator("#bar")).toHaveClass(/open/);
  });

  test("B opens it from the keyboard, Esc closes it", async ({ page }) => {
    await seed(page);
    await page.keyboard.press("b");
    await isOpen(page);
    await page.keyboard.press("Escape");
    await isClosed(page);
    await page.keyboard.press("Shift+B");
    await isOpen(page);
  });

  test("B does nothing on an empty library or while a drawer is open", async ({ page }) => {
    await open(page);
    await page.keyboard.press("b");
    await isClosed(page);
    await page.setInputFiles("#jsonInput", (await import("./helpers")).SAMPLE);
    await expect(page.locator(".page[data-pi]")).toHaveCount(63);
    await openLibrary(page);
    await page.keyboard.press("b");
    await isClosed(page);
  });

  test("Esc closes it and the tab sliding back under the mouse does not reopen it", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await openRuler(page);
    await page.keyboard.press("Escape");
    await isClosed(page);
    await page.waitForTimeout(700); // the tab has slid back under the pointer by now
    await isClosed(page);
    expect(await modes(page)).toEqual([]);
    // really moving the mouse back onto the tab opens it again
    await page.mouse.move(700, 300);
    await page.hover("#bm", { position: { x: 30, y: 30 } });
    await isOpen(page);
  });

  test("a click outside closes it", async ({ page }) => {
    await seed(page);
    await page.keyboard.press("b");
    await isOpen(page);
    await page.mouse.click(300, 300);
    await isClosed(page);
  });
});

test.describe("choosing", () => {
  test("wheel steps move the needle and load the selection once, after it settles", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    await wheel(page);
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[1]);
    await page.waitForTimeout(150);
    await wheel(page);
    await page.waitForTimeout(150);
    await wheel(page);
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[3]);
    // three steps, but only the place where the needle came to rest is loaded
    await expect.poll(() => modes(page)).toHaveLength(1);
    expect(await modeLabel(page)).toBe(labels[3]);
    await page.waitForTimeout(700);
    expect(await modes(page)).toHaveLength(1);
    await isOpen(page); // still open: the mouse is still on it
    await expectPage(page, 0);
  });

  test("one wheel click moves one book, however big it is", async ({ page }) => {
    await seed(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    await page.mouse.wheel(0, 240);
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[1]);
  });

  test("a trackpad swipe, coasting included, moves one book", async ({ page }) => {
    await seed(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    // sent from the page, a frame apart like a real trackpad (page.mouse.wheel calls can be 100 ms apart)
    await page.evaluate(async () => {
      const el = document.getElementById("ruler")!;
      for (const d of [4, 12, 30, 60, 45, 30, 20, 12, 6, 3]) {
        el.dispatchEvent(new WheelEvent("wheel", { deltaY: d, bubbles: true, cancelable: true }));
        await new Promise((r) => setTimeout(r, 16));
      }
    });
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[1]);
  });

  test("scrolling back to where you started loads nothing", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await recordModes(page);
    await openRuler(page);
    await wheel(page);
    await wheel(page, -1);
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText("Book C");
    await page.waitForTimeout(700);
    expect(await modes(page)).toEqual([]);
  });

  test("moving the mouse away selects at once and closes", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    await wheel(page);
    await page.mouse.move(700, 300, { steps: 5 });
    await isClosed(page);
    expect(await modes(page)).toHaveLength(1); // no need to wait for the settle delay
    expect(await modeLabel(page)).toBe(labels[1]);
    await expect(page.locator("#diceBtn")).not.toHaveClass(/on/);
    await page.waitForTimeout(700);
    expect(await modes(page)).toHaveLength(1);
  });

  test("arrow keys move the needle (not the feed) and Enter selects", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await page.keyboard.press("b");
    await isOpen(page);
    const labels = await rulerLabels(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[2]);
    await page.keyboard.press("Enter");
    await isClosed(page);
    expect(await modes(page)).toHaveLength(1);
    expect(await modeLabel(page)).toBe(labels[2]);
    await expectPage(page, 0);
  });

  test("Esc after moving the needle keeps the choice", async ({ page }) => {
    await seed(page);
    await page.keyboard.press("b");
    const labels = await rulerLabels(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Escape");
    await isClosed(page);
    expect(await modeLabel(page)).toBe(labels[1]);
  });

  test("clicking another tick moves to it; clicking the current tick opens it and closes the ruler", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    await page.locator("#tape .tick.cur + .tick + .tick .lb").click();
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[2]);
    await expect.poll(() => modes(page)).toHaveLength(1);
    expect(await modeLabel(page)).toBe(labels[2]);
    await isOpen(page);
    await page.locator("#tape .tick.cur .lb").click();
    await isClosed(page);
    expect(await modes(page)).toHaveLength(1);
  });

  test("clicking the current tick right after moving selects without waiting", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    await wheel(page);
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[1]);
    await page.locator("#tape .tick.cur").click({ position: { x: 80, y: 100 } });
    await isClosed(page);
    expect(await modes(page)).toHaveLength(1);
    expect(await modeLabel(page)).toBe(labels[1]);
  });

  test("from the random mix, clicking the tick under the needle opens it", async ({ page }) => {
    await seed(page);
    await recordModes(page);
    await openRuler(page);
    const labels = await rulerLabels(page);
    await expect(page.locator("#tape .tick.cur .lb")).toHaveText(labels[0]);
    await page.locator("#tape .tick.cur").click({ position: { x: 80, y: 100 } });
    await isClosed(page);
    expect(await modes(page)).toHaveLength(1);
    expect(await modeLabel(page)).toBe(labels[0]);
    await expect(page.locator("#diceBtn")).not.toHaveClass(/on/);
  });

  test("the ruler is endless: it loops past both ends", async ({ page }) => {
    await seed(page);
    await page.keyboard.press("b");
    const labels = await rulerLabels(page);
    const cur = page.locator("#tape .tick.cur .lb");
    await page.keyboard.press("ArrowLeft"); // left of the first item is the last one
    await expect(cur).toHaveText(labels[labels.length - 1]);
    await page.keyboard.press("ArrowRight");
    await expect(cur).toHaveText(labels[0]);
    for (let lap = 0; lap < 3; lap++) {
      for (let i = 1; i <= labels.length; i++) {
        await page.keyboard.press("ArrowRight");
        await expect(cur).toHaveText(labels[i % labels.length]);
      }
    }
    for (let i = labels.length - 1; i >= -labels.length; i--) {
      await page.keyboard.press("ArrowLeft");
      await expect(cur).toHaveText(labels[((i % labels.length) + labels.length) % labels.length]);
    }
    // there is always a tick on both sides of the needle
    await expect(page.locator("#tape .tick.cur + .tick")).toHaveCount(1);
    expect(await page.locator("#tape .tick.cur").evaluate((el) => !!el.previousElementSibling)).toBe(true);
  });

  test("an empty folder can't be opened", async ({ page }) => {
    await seed(page);
    await openLibrary(page);
    await page.click("[data-lib=new-folder]");
    await page.fill("#rn", "Empty one");
    await dialog(page).locator("[data-ok]").click();
    await page.locator("#library [data-close]").click();
    await expect(page.locator("#library")).not.toHaveClass(/open/);
    await recordModes(page);
    await page.keyboard.press("b");
    const labels = await rulerLabels(page);
    expect(labels).toContain("Empty one");
    for (let i = 0; i < labels.indexOf("Empty one"); i++) await page.keyboard.press("ArrowRight");
    await expect(page.locator("#tape .tick.cur")).toHaveClass(/empty/);
    await page.keyboard.press("Enter");
    await expect(toast(page)).toHaveText("“Empty one” has no highlights yet");
    await isOpen(page);
    await page.waitForTimeout(700);
    expect(await modes(page)).toEqual([]);
  });
});
