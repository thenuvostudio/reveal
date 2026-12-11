import { test, expect, type Page, type CDPSession } from "@playwright/test";
import { currentIds, expectPage, feedIds, seed } from "./helpers";

// Runs in the "phone" project only (Pixel 7: 412×839, touch). A finger that drags the feed and then holds still,
// or drags back to where it started, must not make the feed jump, refit or rebuild pages under it, even when
// the phone's toolbar shows or hides (the window height changes) mid-gesture.

/** A finger on the feed, moved in small steps like a real one. */
async function finger(page: Page, x: number, y: number) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  let at = y;
  const pt = (yy: number) => [{ x, y: yy, id: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(at) });
  return {
    async move(to: number, steps = 12) {
      const from = at;
      for (let i = 1; i <= steps; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(from + ((to - from) * i) / steps) });
      at = to;
    },
    async lift() { await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await cdp.detach(); },
  };
}

/** Watches the feed: counts pages taken out of the page (a rebuild) and quote size changes (a refit). */
async function watchFeed(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __watch: { removed: number; refits: number } };
    w.__watch = { removed: 0, refits: 0 };
    const feed = document.getElementById("feed")!;
    new MutationObserver((ms) => ms.forEach((m) => {
      if (m.type === "childList") m.removedNodes.forEach((n) => { if ((n as Element).classList?.contains("page")) w.__watch.removed++; });
      else if ((m.target as Element).classList.contains("quote")) w.__watch.refits++;
    })).observe(feed, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
  });
}
const watched = (page: Page) => page.evaluate(() => (window as unknown as { __watch: { removed: number; refits: number } }).__watch);
const scrollTop = (page: Page) => page.evaluate(() => document.getElementById("feed")!.scrollTop);
/** The feed's position once the last finger move has been applied (the browser scrolls a frame or two later). */
const heldAt = async (page: Page) => {
  let last = -1, now = await scrollTop(page);
  while (now !== last) { await page.waitForTimeout(80); last = now; now = await scrollTop(page); }
  return now;
};

/** All quotes and the pages around the first fitted, and nothing left to do. */
async function ready(page: Page) {
  await page.tap("#allBtn");
  await expectPage(page, 0);
  await expect.poll(() => page.evaluate(() =>
    [0, 1, 2].every((i) => !!(document.getElementById("feed")!.children[i] as HTMLElement).dataset.fit))).toBe(true);
  await page.waitForTimeout(800); // let idle fitting finish
}

test.describe("holding the feed mid-scroll", () => {
  test("a finger held still past halfway doesn't refit, rebuild or move the feed", async ({ page }) => {
    await seed(page);
    await ready(page);
    await watchFeed(page);
    const f = await finger(page, 200, 560);
    await f.move(80); // 480 px up: past half the page
    const held = await heldAt(page);
    expect(held).toBeGreaterThan(0);
    await page.waitForTimeout(600); // well past the old 140 ms "scroll has settled" pause
    expect(await scrollTop(page)).toBe(held);
    expect(await watched(page)).toEqual({ removed: 0, refits: 0 });
    await f.lift();
    await expectPage(page, 1);
    expect((await watched(page)).removed).toBe(0);
  });

  test("dragging back to the starting page without lifting leaves it as it was", async ({ page }) => {
    await seed(page);
    await ready(page);
    await watchFeed(page);
    const f = await finger(page, 200, 560);
    await f.move(80);
    await page.waitForTimeout(400);
    await f.move(560);
    await page.waitForTimeout(400);
    await f.lift();
    await expectPage(page, 0);
    expect(await watched(page)).toEqual({ removed: 0, refits: 0 });
  });

  test("the toolbar showing mid-gesture waits for the finger, then lines the page up", async ({ page }) => {
    await seed(page);
    await ready(page);
    await watchFeed(page);
    const vp = page.viewportSize()!;
    const f = await finger(page, 200, 560);
    await f.move(300);
    const held = await heldAt(page);
    await page.setViewportSize({ width: vp.width, height: vp.height - 56 }); // the address bar comes back
    await page.waitForTimeout(500);
    expect(await scrollTop(page)).toBe(held); // the feed wasn't moved under the finger
    expect((await watched(page)).removed).toBe(0);
    await f.move(560);
    await f.lift();
    await expectPage(page, 0);
    // once at rest the pages take the new height, and no page was rebuilt for a toolbar
    await expect.poll(() => page.evaluate(() => {
      const f = document.getElementById("feed")!;
      return (f.children[0] as HTMLElement).offsetHeight === f.clientHeight;
    })).toBe(true);
    expect((await watched(page)).removed).toBe(0);
  });

  // Deep in the feed, a page index worked out from the window's new height instead of the pages' height drifted
  // by a page or more, so the feed bounced back or jumped to another page when the scroll came to rest.
  for (const [what, dh] of [["shows", -56], ["hides", 56]] as const) {
    test(`deep in the feed, the toolbar ${what} mid-swipe and the next page is still where it lands`, async ({ page }) => {
      await seed(page);
      await ready(page);
      const vp = page.viewportSize()!;
      if (dh > 0) { // start with the bar showing, and the pages already that height
        await page.setViewportSize({ width: vp.width, height: vp.height - dh });
        await expect.poll(() => page.evaluate(() => { const f = document.getElementById("feed")!; return (f.children[0] as HTMLElement).offsetHeight === f.clientHeight; })).toBe(true);
      }
      await page.evaluate(() => { const f = document.getElementById("feed")!; f.scrollTop = 12 * f.clientHeight; });
      await expectPage(page, 12);
      await page.waitForTimeout(400);
      const next = (await feedIds(page))[13];
      await watchFeed(page);
      const f = await finger(page, 200, 560);
      await f.move(400);
      await page.setViewportSize({ width: vp.width, height: (dh > 0 ? vp.height - dh : vp.height) + dh });
      await page.waitForTimeout(200);
      await f.move(60);
      await f.lift();
      // once at rest the pages take the window's new height (until then, helpers that count pages by it misread)
      await expect.poll(() => page.evaluate(() => { const f = document.getElementById("feed")!; return (f.children[0] as HTMLElement).offsetHeight === f.clientHeight; })).toBe(true);
      await expect.poll(() => currentIds(page)).toEqual(next);
      await page.waitForTimeout(600);
      expect(await currentIds(page)).toEqual(next); // and it stays there
      await expectPage(page, 13);
      expect((await watched(page)).removed).toBe(0);
    });
  }
});
