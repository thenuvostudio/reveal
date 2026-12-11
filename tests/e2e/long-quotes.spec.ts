import { test, expect, devices, type Page } from "@playwright/test";
import { dialog, expectPage, feedIds, goTo, openSettings, seed, state } from "./helpers";

// Long highlights: they get more of a shared page, a page of their own when they can't share one readably,
// and a "Read all" button when even a whole page at the smallest size can't hold them.

const LONG = "她把那封信又讀了一遍，" .repeat(400); // 4,400 characters: more than any page can show
/** Adds a book holding one very long highlight between two short ones, and opens it. */
async function addLongBook(page: Page) {
  const csv = `章節,劃線時間,劃線內容,註記\n1,2025-01-01 10:00,短的一句。,\n1,2025-01-02 10:00,${LONG},\n1,2025-01-03 10:00,另一句短的。,\n`;
  await page.setInputFiles("#csvInput", { name: "long.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.fill("input[data-i='0']", "長信");
  await page.click(".modal [data-ok]");
  await expect(page.getByTestId("progress")).toHaveText("長信", { timeout: 5000 });
  await page.getByTestId("hop").click().catch(() => {});
  await expect(page.getByTestId("hop")).toBeHidden();
}
async function perScroll(page: Page, n: number) {
  await openSettings(page);
  await page.click(`#segN [data-v='${n}']`);
  await page.keyboard.press("Escape");
}

test("a quote too long to share gets a page of its own, and Read all shows the whole of it", async ({ page }) => {
  await seed(page);
  await addLongBook(page);
  await perScroll(page, 3);
  const ids = await feedIds(page);
  expect(ids.map((p) => p.length)).toEqual([2, 1]); // the two short ones fill the first page, then the long one alone
  await expect(page.locator(".page[data-pi='1']")).toHaveClass(/solo/);
  await page.keyboard.press("ArrowDown");
  await expectPage(page, 1);
  const slot = page.locator(".page[data-pi='1'] .slot[data-id]");
  await expect(slot).toHaveAttribute("data-clip", ""); // too long even alone at the smallest size
  await expect(slot.locator(".quote")).toHaveCSS("font-size", "14px");
  // the clipped text stays inside the page, above the book line
  const [q, attr] = await Promise.all([slot.locator(".quote").boundingBox(), slot.locator(".attr").boundingBox()]);
  expect(q!.y + q!.height).toBeLessThanOrEqual(attr!.y);
  await slot.getByTestId("read-all").click();
  const reader = page.getByTestId("reader");
  await expect(reader).toBeVisible();
  await expect(reader.locator("h3")).toHaveText("長信");
  expect((await reader.locator(".rtext").textContent())!.replace(/\s/g, "")).toBe(LONG);
  expect(await state<string | null>(page, "s => s.lib.highlights.find(h => h.text.length > 4000)?.text.slice(0, 4)")).toBe("她把那封");
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(reader).toHaveCount(0);
  // quotes that fit show no button
  await expect(page.locator(".page[data-pi='0'] [data-testid=read-all]:visible")).toHaveCount(0);
});

test("text is fitted when scrolling stops, never while scrolling", async ({ page }) => {
  await seed(page);
  await goTo(page, "book", "bA");
  await perScroll(page, 3);
  const fitted = (i?: number) => page.evaluate((i) => {
    const f = document.getElementById("feed")!;
    return !!(f.children[i ?? Math.round(f.scrollTop / f.clientHeight)] as HTMLElement).dataset.fit;
  }, i);
  await expect.poll(() => fitted()).toBe(true);
  await page.waitForTimeout(600); // let the pages ahead be fitted while idle
  await page.evaluate(() => {
    const w = window as unknown as { log: [string, number][] };
    w.log = [];
    const f = document.getElementById("feed")!;
    f.addEventListener("scroll", () => w.log.push(["scroll", performance.now()]));
    new MutationObserver((m) => { for (const r of m) if (r.attributeName === "data-fit") w.log.push(["fit", performance.now()]); })
      .observe(f, { subtree: true, attributes: true, attributeFilter: ["data-fit"] });
  });
  // fling the wheel through several pages, then let it come to rest
  await page.mouse.move(700, 450);
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(30); }
  await expect.poll(() => fitted()).toBe(true);
  const log = await page.evaluate(() => (window as unknown as { log: [string, number][] }).log);
  const scrolls = log.filter(([k]) => k === "scroll").map(([, t]) => t);
  const fits = log.filter(([k]) => k === "fit").map(([, t]) => t);
  expect(scrolls.length).toBeGreaterThan(5);
  expect(await page.evaluate(() => document.getElementById("feed")!.scrollTop)).toBeGreaterThan(900);
  // no text was measured or resized while the feed was moving: only after the last scroll
  expect(fits.filter((t) => t < scrolls.at(-1)!)).toEqual([]);
});

test.describe("on a phone", () => {
  test.use((({ defaultBrowserType: _, ...d }) => d)(devices["Pixel 7"]));

  test("three to a page, no quote runs under the top bar or the bookmark, and the book line is one line", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    await perScroll(page, 3);
    const n = (await feedIds(page)).length;
    const top = (await page.locator("#top").boundingBox())!;
    const vh = page.viewportSize()!.height;
    for (let i = 0; i < n; i++) {
      if (i) { await page.keyboard.press("ArrowDown"); await expectPage(page, i); }
      await expect.poll(() => page.evaluate((i) => !!document.querySelector<HTMLElement>(`.page[data-pi='${i}']`)!.dataset.fit, i)).toBe(true);
      const boxes = await page.evaluate((i) => [...document.querySelectorAll<HTMLElement>(`.page[data-pi='${i}'] .slot[data-id]`)].map((s) => {
        const q = s.querySelector<HTMLElement>(".quote")!.getBoundingClientRect();
        const a = s.querySelector<HTMLElement>(".attr")!;
        return { top: q.top, bottom: a.getBoundingClientRect().bottom, attrLines: a.getBoundingClientRect().height < 1.9 * parseFloat(getComputedStyle(a).fontSize) ? 1 : 2 };
      }), i);
      for (const b of boxes) {
        expect(b.top, `page ${i}`).toBeGreaterThanOrEqual(top.y + top.height);
        expect(b.bottom, `page ${i}`).toBeLessThanOrEqual(vh - 40); // clear of the bookmark tab
        expect(b.attrLines, `page ${i}`).toBe(1);
      }
    }
  });
});
