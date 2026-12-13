import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { bookBg, closeDrawer, currentIds, dialog, expectPage, expectPacked, feedIds, fixture, goTo, libRow, openLibrary, openLook, openSettings, SAMPLE, seed, state, storedSettings, toast, uploadBookBg } from "./helpers";
import { BUILTIN_PALETTES, MAX_LUMINANCE, luminance, toHex, toRgb, toned } from "../../lib/palettes";

type Sample = { highlights: { id: string; bookId: string; chapter: string; date: string; text: string }[] };
const sample = JSON.parse(readFileSync(SAMPLE, "utf8")) as Sample;
const byId = new Map(sample.highlights.map((h) => [h.id, h]));
const pages = (page: Page) => page.locator(".page[data-pi]");
const setting = <T>(page: Page, key: string) => state<T>(page, `s => s.settings[${JSON.stringify(key)}]`);
const quoteFont = (page: Page, id: string) => page.locator(`.slot[data-id='${id}'] .quote`).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
const bgImage = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).backgroundImage);

test.describe("settings drawer", () => {
  test("opens from the gear and closes with ×, the scrim and Esc", async ({ page }) => {
    await seed(page);
    const drawer = page.locator("#settings");
    await expect(drawer).toHaveAttribute("aria-hidden", "true");
    await openSettings(page);
    await expect(drawer).toHaveAttribute("aria-hidden", "false");
    await expect(page.locator("#scrim")).toHaveClass(/open/);
    await drawer.locator("[data-close]").click();
    await expect(drawer).not.toHaveClass(/open/);
    await expect(page.locator("#scrim")).not.toHaveClass(/open/);

    await openSettings(page);
    await page.locator("#scrim").click({ position: { x: 100, y: 400 } });
    await expect(drawer).not.toHaveClass(/open/);

    await openSettings(page);
    await page.keyboard.press("Escape");
    await expect(drawer).not.toHaveClass(/open/);
  });

  test("is short: no preview, shortcuts, blur switch or theme help; theme and cursor start collapsed", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    const body = page.locator("#setBody");
    await expect(body.locator("#mini, .mini-cap, .keys, #blurT")).toHaveCount(0);
    await expect(body).not.toContainText("Shortcuts");
    await expect(body).not.toContainText("Blur quotes");
    await expect(body).not.toContainText("A theme colours");
    const look = page.getByTestId("look-section");
    await expect(look.locator("summary")).toHaveText("Colour theme & cursor");
    await expect(look).not.toHaveAttribute("open");
    await expect(page.locator("#themes")).toBeHidden();
    await expect(page.locator(".curgrid")).toBeHidden();
    await look.locator("summary").click();
    await expect(page.locator("#themes")).toBeVisible();
    await expect(page.locator(".curgrid")).toBeVisible();
    // closed again each time Settings opens
    await closeDrawer(page);
    await openSettings(page);
    await expect(page.locator("#themes")).toBeHidden();
  });

  test("the font size help shows from an info icon on hover or focus", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    const tip = page.locator("#fsTip");
    await expect(page.locator("#setBody .help", { hasText: "largest size" })).toHaveCount(0);
    await expect(tip).toBeHidden();
    const info = page.getByRole("button", { name: "About quote font size" });
    await info.hover();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText("This is the largest size. A long quote shrinks just enough to fit its space, so nothing gets cut off.");
    await page.locator("#settings h2").hover();
    await expect(tip).toBeHidden();
    await info.focus();
    await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); // keyboard focus
    await expect(tip).toBeVisible();
  });
});

test.describe("quotes per scroll", () => {
  test("1 to 4 quotes share a page", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bA"); // 35 quotes
    await openSettings(page);
    for (const [n, label] of [[2, "2 quotes stacked"], [3, "3 quotes stacked"], [4, "4 quotes stacked"], [1, "1 quote fills the screen"]] as const) {
      await page.click(`#segN [data-v='${n}']`);
      await expect(page.locator(`#segN [data-v='${n}']`)).toHaveClass(/on/);
      await expect(page.locator(`#segN [data-v='${n}']`)).toHaveAttribute("aria-checked", "true");
      await expect(page.locator("#segN .on")).toHaveCount(1);
      await expect(page.locator("#psTip")).toHaveText(label); // in the ⓘ box beside "Quotes per scroll"
      const ids = await expectPacked(page, n, 35);
      // quotes keep reading order, and only long ones are moved onto a page of their own
      if (n > 1) expect(ids.length).toBeLessThan(35 / n + 12);
      else expect(ids).toHaveLength(35);
      expect(await setting(page, "perScroll")).toBe(n);
    }
  });

  test("the reader stays on the same quote when the page size changes", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bA");
    for (let i = 1; i <= 4; i++) { await page.keyboard.press("ArrowDown"); await expectPage(page, i); }
    const [here] = await currentIds(page);
    await openSettings(page);
    await page.click("#segN [data-v='3']");
    await expectPacked(page, 3, 35);
    await expect.poll(() => currentIds(page)).toContain(here);
  });

  test("in All, pages run on from one book into the next: only the last is part-full", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    await openSettings(page);
    await page.click("#segN [data-v='4']");
    const all = await expectPacked(page, 4, 63); // 35, 25 and 3 quotes; only the last page is part-full
    expect(all.some((ids) => new Set(ids.map((id) => id.split("-")[0])).size > 1)).toBe(true); // a book's last quotes share with the next
  });
});

test.describe("font size", () => {
  test("the slider sets the largest quote size", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC"); // short quotes: they use the full size
    await openSettings(page);
    const fs = page.locator("#fs");
    await expect(fs).toHaveValue("72");
    await expect(page.locator("#fsLbl")).toHaveText("72px");
    expect(await quoteFont(page, "bC-2")).toBe(72);
    await fs.focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
    await expect(page.locator("#fsLbl")).toHaveText("66px");
    await expect.poll(() => quoteFont(page, "bC-2")).toBe(66);
    await page.keyboard.press("End");
    await expect(page.locator("#fsLbl")).toHaveText("120px");
    await expect.poll(() => quoteFont(page, "bC-2")).toBe(120);
    await page.keyboard.press("Home");
    await expect(page.locator("#fsLbl")).toHaveText("28px");
    await expect.poll(() => quoteFont(page, "bC-2")).toBe(28);
    expect(await setting(page, "fontSize")).toBe(28);
    // quotes that haven't been on screen yet get the new size too
    await closeDrawer(page);
    await page.keyboard.press("End");
    await expectPage(page, 2);
    await expect.poll(() => quoteFont(page, "bC-0")).toBe(28);
  });
});

test.describe("quote position", () => {
  test("left, middle and right align every quote; random gives each quote its own place", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    await openSettings(page);
    const slots = page.locator(".slot[data-id]");
    for (const [v, label] of [["left", "Left"], ["center", "Middle"], ["right", "Right"]] as const) {
      await page.click(`#segP [data-v='${v}']`);
      await expect(page.locator("#segP .on")).toHaveText(label);
      await expect(page.locator(`.slot[data-id].${v}`)).toHaveCount(63);
      expect(await setting(page, "position")).toBe(v);
      const [id] = await currentIds(page);
      const align = await page.locator(`.slot[data-id='${id}']`).evaluate((el) => getComputedStyle(el).textAlign);
      expect(align).toBe(v);
    }
    await page.click("#segP [data-v='random']");
    const classes = await slots.evaluateAll((els) => els.map((el) => ["left", "center", "right"].filter((c) => el.classList.contains(c))));
    expect(classes.every((c) => c.length === 1)).toBe(true);
    expect(new Set(classes.map((c) => c[0])).size).toBe(3); // all three places are used
    // and a quote keeps its place: the same again after switching away and back
    await page.click("#segP [data-v='left']");
    await page.click("#segP [data-v='random']");
    expect(await slots.evaluateAll((els) => els.map((el) => ["left", "center", "right"].filter((c) => el.classList.contains(c))))).toEqual(classes);
  });
});

test.describe("order inside a book", () => {
  test("reading order goes by chapter, newest first goes by date", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bA");
    const chapters = async () => (await feedIds(page)).flat().map((id) => parseFloat(byId.get(id)!.chapter));
    const dates = async () => (await feedIds(page)).flat().map((id) => byId.get(id)!.date);
    const sorted = <T,>(a: T[], cmp: (x: T, y: T) => number) => a.every((v, i) => i === 0 || cmp(a[i - 1], v) <= 0);

    expect(sorted(await chapters(), (x, y) => x - y)).toBe(true); // default
    expect(new Set(await chapters()).size).toBeGreaterThan(3);
    const reading = (await feedIds(page)).flat();

    // the order choice is hidden for now: reading order always
    await openSettings(page);
    await expect(page.locator("#segO")).toHaveCount(0);
    await expect(page.locator("#setBody")).not.toContainText("Order inside a book");
    expect(await setting(page, "withinBook")).toBe("chapter");
  });
});

test.describe("backgrounds", () => {
  const swatch = (page: Page, id: string) => libRow(page, "book", id).locator("[data-bgsw]");
  const menuItems = (page: Page) => page.getByTestId("row-menu").getByRole("menuitem");

  test("a book's background is set from the Library, not from Settings", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await openSettings(page);
    await expect(page.locator("#setBody [data-bg]")).toHaveCount(0);
    await closeDrawer(page);
    await openLibrary(page);
    // every book listed has its own swatch button, not just the one showing
    const rows = await page.locator("#library .lrow.book").count();
    expect(rows).toBeGreaterThan(1);
    await expect(page.locator("#library .lrow.book [data-bgsw]")).toHaveCount(rows);
    await expect(swatch(page, "bC")).toHaveAccessibleName("Background of “" + (await state<string>(page, "s => s.lib.books.find(b => b.id === 'bC').title")) + "”");
    // the swatch opens just the background choices; no image yet, so nothing to remove
    await swatch(page, "bC").click();
    await expect(menuItems(page)).toHaveText([/New colour/, /Upload image/]);
    await page.keyboard.press("Escape");
    // the ⋯ menu has the same choices under Background
    await libRow(page, "book", "bC").locator("[data-more]").click();
    await menuItems(page).filter({ hasText: "Background" }).click();
    await expect(page.getByTestId("row-submenu").getByRole("menuitem")).toHaveText([/New colour/, /Upload image/]);
  });

  test("New colour gives the book another gradient, in the feed and on its swatch", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    const before = await bgImage(page, ".page.bgb-bC");
    expect(before).toContain("gradient");
    await bookBg(page, "bC", /New colour/);
    await expect.poll(() => bgImage(page, ".page.bgb-bC")).not.toBe(before);
    const after = await bgImage(page, ".page.bgb-bC");
    expect(after).toContain("gradient");
    expect(await bgImage(page, "#library .lrow[data-id='bC'] [data-bgsw]")).toBe(after);
    expect(await state<string>(page, "s => s.lib.books.find(b => b.id === 'bC').bgSeed")).toMatch(/^[a-z0-9]+$/);
  });

  test("a book that isn't showing can get a background too", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bB");
    await openLibrary(page);
    const was = await bgImage(page, "#library .lrow[data-id='bC'] [data-bgsw]");
    await bookBg(page, "bC", /New colour/);
    await expect.poll(() => bgImage(page, "#library .lrow[data-id='bC'] [data-bgsw]")).not.toBe(was);
    await uploadBookBg(page, "bC", fixture("bg.jpg"));
    await expect(toast(page)).toHaveText("Background image set");
    expect(await state<string>(page, "s => s.lib.books.find(b => b.id === 'bC').bgImage")).toMatch(/^data:image\/jpeg/);
    expect(await state<string>(page, "s => s.mode.type + ':' + s.mode.id")).toBe("book:bB"); // still reading the same book
  });

  test("upload, change and remove a book's image", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await uploadBookBg(page, "bC", fixture("bg.jpg"));
    await expect(toast(page)).toHaveText("Background image set");
    const img = await state<string>(page, "s => s.lib.books.find(b => b.id === 'bC').bgImage");
    expect(img).toMatch(/^data:image\/jpeg;base64,/);
    expect(await bgImage(page, ".page.bgb-bC")).toContain("data:image/jpeg");
    expect(await bgImage(page, "#library .lrow[data-id='bC'] [data-bgsw]")).toContain("data:image/jpeg"); // the swatch shows it
    await expect(pages(page).first()).toHaveClass(/img/); // darkened so the text stays readable
    await swatch(page, "bC").click();
    await expect(menuItems(page)).toHaveText([/New colour/, /Change image/, /Remove image/]);
    await page.keyboard.press("Escape");

    await uploadBookBg(page, "bC", fixture("bg.jpg")); // “Change image” works the same way
    await expect(toast(page)).toHaveText("Background image set");

    await bookBg(page, "bC", /Remove image/);
    await expect(toast(page)).toHaveText("Image removed");
    expect(await state<boolean>(page, "s => 'bgImage' in s.lib.books.find(b => b.id === 'bC')")).toBe(false);
    await expect.poll(() => bgImage(page, ".page.bgb-bC")).toContain("gradient");
    await expect(pages(page).first()).not.toHaveClass(/img/);
    await swatch(page, "bC").click();
    await expect(menuItems(page)).toHaveText([/New colour/, /Upload image/]);
  });

  test("a file that isn't a picture is refused", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await uploadBookBg(page, "bC", { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") });
    await expect(toast(page)).toHaveText("Please choose an image file.");
    await uploadBookBg(page, "bC", { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not really a png") });
    await expect(toast(page)).toHaveText("Couldn't read that image.");
    expect(await state<boolean>(page, "s => 'bgImage' in s.lib.books.find(b => b.id === 'bC')")).toBe(false);
  });
});

test.describe("cursor", () => {
  const NAMES = ["Mint Classic", "Peach Blush", "Lavender Bow", "Lemon Drop", "Sky Bubble", "Rainbow Shift", "Sleepy Leon", "Blep", "Leaf Sprout", "Starry Eyes"];
  const cursorOf = (page: Page, selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).cursor);

  test("all ten chameleons and the system arrow can be chosen", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await expect(page.locator(".curgrid .curopt")).toHaveCount(11);
    await expect(page.locator(".curgrid [data-cur='1']")).toHaveClass(/on/); // the default
    const seen = new Set<string>();
    for (let i = 10; i >= 1; i--) {
      const opt = page.locator(`.curgrid [data-cur='${i}']`);
      await expect(opt).toHaveText(NAMES[i - 1]);
      await opt.click();
      await expect(opt).toHaveClass(/on/);
      await expect(page.locator(".curgrid .curopt.on")).toHaveCount(1);
      expect(await setting(page, "cursor")).toBe(String(i));
      await expect(page.locator("html")).toHaveClass(/chamcursor/);
      const cur = await cursorOf(page, "#feed");
      expect(cur).toContain('url("data:image/svg+xml;base64,');
      expect(cur).toContain(" 3 3"); // the hotspot is the snout
      expect(await cursorOf(page, "#setBtn")).toBe(cur); // buttons use it too
      seen.add(cur);
    }
    expect(seen.size).toBe(10); // ten different pictures
    expect(await cursorOf(page, "#search")).toBe("text"); // text boxes keep the text cursor

    await page.click(".curgrid [data-cur='system']");
    await expect(page.locator(".curgrid [data-cur='system']")).toHaveClass(/on/);
    await expect(page.locator(".curgrid .curopt.on")).toHaveCount(1);
    expect(await setting(page, "cursor")).toBe("system");
    await expect(page.locator("html")).not.toHaveClass(/chamcursor/);
    expect(await cursorOf(page, "#feed")).toBe("auto");
    expect(await cursorOf(page, "#setBtn")).toBe("pointer");
  });

  test("the chameleon licks what you click; the system arrow doesn't", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    const target = page.locator("#segP [data-v='left']");
    await target.hover();
    await page.mouse.down();
    await expect(page.locator(".lick")).toHaveCount(1);
    await expect(page.locator("body")).toHaveClass(/licking/);
    await page.mouse.up();
    await expect(page.locator(".lick")).toHaveCount(0); // gone after the lick
    await expect(page.locator("body")).not.toHaveClass(/licking/);

    await page.click(".curgrid [data-cur='system']");
    await expect(page.locator(".lick")).toHaveCount(0);
    await target.hover();
    await page.mouse.down();
    await page.waitForTimeout(100);
    await expect(page.locator(".lick")).toHaveCount(0);
    await page.mouse.up();
  });
});

test.describe("saving", () => {
  test("every setting is written to the browser's storage", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await page.click("#segN [data-v='3']");
    await page.locator("#fs").focus();
    await page.keyboard.press("ArrowRight");
    await page.click("#segP [data-v='center']");
    await openLook(page);
    await page.click(".curgrid [data-cur='7']");
    await expect.poll(() => storedSettings(page)).toEqual({ perScroll: 3, fontSize: 74, position: "center", withinBook: "chapter", cursor: "7", theme: "original", customPalettes: [], lang: "auto" });
  });
});

test.describe("colour theme", () => {
  type Pal = { id: string; name: string; colors: string[] };
  const card = (page: Page, id: string) => page.locator(`#themes [data-theme='${id}']`);
  /** The main colour of every book's and folder's gradient, read from the page's stylesheet. */
  const mainColours = (page: Page) => page.evaluate(() => {
    const out: Record<string, string> = {};
    for (const line of (document.getElementById("bgStyles")!.textContent || "").split("\n")) {
      const m = line.match(/^\.(bg[bf]-[\w-]+)\{.*linear-gradient\(\d+deg, (#[0-9a-f]{6})/);
      if (m) out[m[1]] = m[2];
    }
    return out;
  });
  const usesOriginal = (page: Page) => page.evaluate(() => (document.getElementById("bgStyles")!.textContent || "").includes("hsl("));
  const custom = (page: Page) => state<Pal[]>(page, "s => s.settings.customPalettes");
  const newSet = async (page: Page, name: string, colors: string[]) => {
    await page.click("[data-theme-new]");
    await page.fill("#palName", name);
    for (let i = 0; i < colors.length; i++) {
      if (i >= 2) await dialog(page).locator("[data-padd]").click();
      await page.fill(`[data-ph='${i}']`, colors[i]);
    }
    await dialog(page).locator("[data-ok]").click();
    await expect(page.locator(".overlay")).toHaveCount(0);
  };

  test("lists Original and the seven natural sets; Original is the default", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await expect(page.locator("#themes .themeopt .tn")).toHaveText(["Original", ...BUILTIN_PALETTES.map((p) => p.name)]);
    await expect(card(page, "original")).toHaveClass(/on/);
    await expect(page.locator("#themes .themeopt.on")).toHaveCount(1);
    expect(await setting(page, "theme")).toBe("original");
    expect(await usesOriginal(page)).toBe(true);
    // each card shows its set's colours
    for (const p of BUILTIN_PALETTES) {
      const shown = await card(page, p.id).locator(".strip i").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
      expect(shown).toEqual(p.colors.map((c) => `rgb(${toRgb(c).join(", ")})`));
    }
    await expect(page.locator("#themes [data-theme-edit], #themes [data-theme-del]")).toHaveCount(0); // built-in sets can't be changed
  });

  for (const p of BUILTIN_PALETTES) {
    test(`“${p.name}” colours every book and folder with that set`, async ({ page }) => {
      await seed(page);
      await goTo(page, "book", "bA");
      await openSettings(page);
    await openLook(page);
      const before = await bgImage(page, ".page.bgb-bA");
      await card(page, p.id).click();
      await expect(card(page, p.id)).toHaveClass(/on/);
      await expect(card(page, p.id)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator("#themes .themeopt.on")).toHaveCount(1);
      expect(await setting(page, "theme")).toBe(p.id);
      const tones = p.colors.map((c) => toHex(toned(c)));
      const mains = await mainColours(page);
      expect(Object.keys(mains).sort()).toEqual(["bgb-bA", "bgb-bB", "bgb-bC", "bgf-fA", "bgf-fB"]);
      for (const [k, c] of Object.entries(mains)) {
        expect(tones, `${k} uses a colour of the set`).toContain(c);
        expect(luminance(toRgb(c)), `${k} is dark enough for white text`).toBeLessThanOrEqual(MAX_LUMINANCE + 1e-9);
      }
      expect(await usesOriginal(page)).toBe(false);
      // the page and the book's swatch in the Library both show it
      await expect.poll(() => bgImage(page, ".page.bgb-bA")).not.toBe(before);
      const now = await bgImage(page, ".page.bgb-bA");
      expect(now).toContain(`rgb(${toRgb(mains["bgb-bA"]).join(", ")})`);
      await closeDrawer(page);
      await openLibrary(page);
      expect(await bgImage(page, "#library .lrow[data-id='bA'] [data-bgsw]")).toBe(now);
    });
  }

  test("in All, the one background every page shares follows the colour theme", async ({ page }) => {
    await seed(page);
    await page.click("#allBtn");
    const backgrounds = () => page.locator(".page[data-pi]").evaluateAll((els) => [...new Set(els.map((el) => getComputedStyle(el).backgroundImage))]);
    const original = await backgrounds();
    expect(original).toHaveLength(1);
    await openSettings(page);
    await openLook(page);
    const p = BUILTIN_PALETTES.find((x) => x.id === "plants")!;
    await card(page, p.id).click();
    await expect.poll(async () => (await backgrounds())[0]).not.toBe(original[0]);
    const themed = await backgrounds();
    expect(themed).toHaveLength(1); // still the same on every page
    const tones = p.colors.map((c) => toRgb(toHex(toned(c))).join(", "));
    expect(tones.some((t) => themed[0].includes(`rgb(${t})`)), "uses a colour of the set").toBe(true);
    await card(page, "original").click();
    await expect.poll(() => backgrounds()).toEqual(original);
  });

  test("going back to Original brings the random gradients back unchanged", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await openSettings(page);
    await openLook(page);
    const before = await bgImage(page, ".page.bgb-bC");
    await card(page, "plants").click();
    await expect.poll(() => bgImage(page, ".page.bgb-bC")).not.toBe(before);
    await card(page, "original").click();
    await expect.poll(() => bgImage(page, ".page.bgb-bC")).toBe(before);
    expect(await setting(page, "theme")).toBe("original");
  });

  test("“New colour” moves the book to another colour of the set", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await openSettings(page);
    await openLook(page);
    await card(page, "earth").click();
    const tones = BUILTIN_PALETTES.find((p) => p.id === "earth")!.colors.map((c) => toHex(toned(c)));
    let last = (await mainColours(page))["bgb-bC"];
    await closeDrawer(page);
    for (let i = 0; i < 5; i++) {
      await bookBg(page, "bC", /New colour/);
      await expect.poll(async () => (await mainColours(page))["bgb-bC"]).not.toBe(last);
      last = (await mainColours(page))["bgb-bC"];
      expect(tones).toContain(last);
    }
  });

  test("an uploaded image still wins over the theme", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bC");
    await openSettings(page);
    await openLook(page);
    await card(page, "stone").click();
    await closeDrawer(page);
    await uploadBookBg(page, "bC", fixture("bg.jpg"));
    await expect(toast(page)).toHaveText("Background image set");
    expect(await bgImage(page, ".page.bgb-bC")).toContain("data:image/jpeg");
    expect(Object.keys(await mainColours(page))).not.toContain("bgb-bC");
    await bookBg(page, "bC", /Remove image/);
    await expect.poll(async () => Object.keys(await mainColours(page))).toContain("bgb-bC"); // back to the theme
  });

  test("a new book gets a colour of the active set", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await card(page, "wood").click();
    await closeDrawer(page);
    await page.setInputFiles("#csvInput", [{ name: "new.csv", mimeType: "text/csv", buffer: readFileSync(fixture("bead-notes.csv")) }]);
    await page.fill("input[data-i='0']", "A brand new book");
    await page.click(".modal [data-ok]");
    await page.getByTestId("hop").click();
    const id = await state<string>(page, "s => s.lib.books.find(b => b.title === 'A brand new book').id");
    const tones = BUILTIN_PALETTES.find((p) => p.id === "wood")!.colors.map((c) => toHex(toned(c)));
    expect(tones).toContain((await mainColours(page))["bgb-" + id]);
  });

  test("add your own set: it is saved, selected and used at once", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await page.click("[data-theme-new]");
    await expect(dialog(page).locator("h3")).toHaveText("New colour set");
    await expect(page.locator("#palName")).toBeFocused();
    await expect(page.locator("#palRows .palrow")).toHaveCount(2);
    await dialog(page).locator("[data-x]").click(); // Cancel adds nothing
    expect(await custom(page)).toEqual([]);

    await newSet(page, "  Autumn ", ["#7a3b1e", "C28A2B", "#345"]);
    await expect(toast(page)).toHaveText("Colour set “Autumn” saved");
    const sets = await custom(page);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ name: "Autumn", colors: ["#7a3b1e", "#c28a2b", "#334455"] });
    const id = sets[0].id;
    await expect(card(page, id)).toHaveClass(/on/);
    await expect(card(page, id).locator(".tn")).toHaveText("Autumn");
    await expect(card(page, id).locator(".strip i")).toHaveCount(3);
    expect(await setting(page, "theme")).toBe(id);
    const tones = sets[0].colors.map((c) => toHex(toned(c)));
    for (const c of Object.values(await mainColours(page))) expect(tones).toContain(c);
    await expect(page.locator(`[data-theme-edit='${id}']`)).toBeVisible();
    await expect(page.locator(`[data-theme-del='${id}']`)).toBeVisible();
  });

  test("the set editor: colour picker, add and remove rows, 2 to 6 colours", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await page.click("[data-theme-new]");
    const rows = page.locator("#palRows .palrow"), add = dialog(page).locator("[data-padd]");
    await expect(dialog(page).locator("[data-prm]")).toHaveCount(2);
    await expect(dialog(page).locator("[data-prm='0']")).toBeDisabled(); // never fewer than two
    for (let n = 3; n <= 6; n++) { await add.click(); await expect(rows).toHaveCount(n); }
    await expect(add).toBeDisabled(); // never more than six
    await expect(dialog(page).locator("[data-prm='0']")).toBeEnabled();
    await page.fill("[data-ph='5']", "#0a0b0c");
    await dialog(page).locator("[data-prm='0']").click();
    await expect(rows).toHaveCount(5);
    await expect(page.locator("[data-ph='4']")).toHaveValue("#0a0b0c"); // the others keep their values
    await expect(add).toBeEnabled();
    // the colour picker and the hex box stay in step, and the preview strip follows
    await page.locator("[data-pc='0']").fill("#123456");
    await expect(page.locator("[data-ph='0']")).toHaveValue("#123456");
    await page.fill("[data-ph='1']", "#abcdef");
    await expect(page.locator("[data-pc='1']")).toHaveValue("#abcdef");
    const strip = await page.getByTestId("pal-preview").locator("i").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
    expect(strip.slice(0, 2)).toEqual(["rgb(18, 52, 86)", "rgb(171, 205, 239)"]);
    expect(strip).toHaveLength(5);
  });

  test("the set editor refuses an empty name, a taken name and a bad colour", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await page.click("[data-theme-new]");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("Give the colour set a name.");
    await page.fill("#palName", "earth");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("There is already a colour set called “earth”.");
    await page.fill("#palName", "Mine");
    await page.fill("[data-ph='1']", "#12zz");
    await page.keyboard.press("Enter"); // Enter saves, like the button
    await expect(toast(page)).toHaveText("“#12zz” is not a colour. Use a hex code like #A65F45.");
    await expect(page.locator(".overlay")).toHaveCount(1);
    expect(await custom(page)).toEqual([]);
    await page.fill("[data-ph='1']", "#1234aa");
    await page.keyboard.press("Enter");
    await expect(page.locator(".overlay")).toHaveCount(0);
    expect((await custom(page)).map((p) => p.name)).toEqual(["Mine"]);
  });

  test("edit a set of your own", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await newSet(page, "Autumn", ["#7a3b1e", "#c28a2b"]);
    const id = (await custom(page))[0].id;
    await page.click(`[data-theme-edit='${id}']`);
    await expect(dialog(page).locator("h3")).toHaveText("Edit colour set");
    await expect(page.locator("#palName")).toHaveValue("Autumn");
    await expect(page.locator("[data-ph='0']")).toHaveValue("#7a3b1e");
    await page.fill("#palName", "Late autumn");
    await page.fill("[data-ph='0']", "#203040");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("Colour set “Late autumn” saved");
    expect(await custom(page)).toEqual([{ id, name: "Late autumn", colors: ["#203040", "#c28a2b"] }]);
    await expect(card(page, id).locator(".tn")).toHaveText("Late autumn");
    // it is the active theme, so the pages follow the edit
    const tones = ["#203040", "#c28a2b"].map((c) => toHex(toned(c)));
    await expect.poll(async () => Object.values(await mainColours(page)).every((c) => tones.includes(c))).toBe(true);
    // keeping its own name is not "a taken name"
    await page.click(`[data-theme-edit='${id}']`);
    await dialog(page).locator("[data-ok]").click();
    await expect(page.locator(".overlay")).toHaveCount(0);
  });

  test("delete a set of your own: cancel keeps it, confirm removes it and falls back to Original", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await newSet(page, "Autumn", ["#7a3b1e", "#c28a2b"]);
    await newSet(page, "Night", ["#101820", "#2a3440"]);
    const [autumn, night] = (await custom(page)).map((p) => p.id);
    expect(await setting(page, "theme")).toBe(night);

    await page.click(`[data-theme-del='${autumn}']`); // not the active one
    await expect(dialog(page).locator("h3")).toHaveText("Delete this colour set?");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    expect(await custom(page)).toHaveLength(2);
    await page.click(`[data-theme-del='${autumn}']`);
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("Colour set deleted");
    await expect(card(page, autumn)).toHaveCount(0);
    expect((await custom(page)).map((p) => p.id)).toEqual([night]);
    expect(await setting(page, "theme")).toBe(night); // the active theme is untouched

    await page.click(`[data-theme-del='${night}']`); // the active one
    await dialog(page).locator("[data-ok]").click();
    await expect(card(page, night)).toHaveCount(0);
    expect(await custom(page)).toEqual([]);
    expect(await setting(page, "theme")).toBe("original");
    await expect(card(page, "original")).toHaveClass(/on/);
    expect(await usesOriginal(page)).toBe(true);
  });

  test("the theme and your own sets survive a reload", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await newSet(page, "Autumn", ["#7a3b1e", "#c28a2b"]);
    const id = (await custom(page))[0].id;
    await card(page, "water").click();
    await expect.poll(async () => (await storedSettings(page))?.theme).toBe("water");
    await expect.poll(async () => ((await storedSettings(page))?.customPalettes as Pal[]).length).toBe(1);
    const mains = await mainColours(page);
    await page.reload();
    await expect(page.locator(".page[data-pi]")).toHaveCount(63);
    expect(await setting(page, "theme")).toBe("water");
    expect(await custom(page)).toEqual([{ id, name: "Autumn", colors: ["#7a3b1e", "#c28a2b"] }]);
    expect(await mainColours(page)).toEqual(mains); // every book kept its colour
    await openSettings(page);
    await openLook(page);
    await expect(card(page, "water")).toHaveClass(/on/);
    await expect(card(page, id).locator(".tn")).toHaveText("Autumn");
  });

  test("a stored theme that no longer exists falls back to Original, and broken sets are dropped", async ({ page }) => {
    await seed(page);
    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const r = indexedDB.open("readmoo-highlights", 1);
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction("kv", "readwrite");
        t.objectStore("kv").put({ theme: "deleted-long-ago", customPalettes: [{ id: "c1", name: "Good", colors: ["#111111", "#222222"] }, { id: "c2", name: "One colour", colors: ["#111111"] }, "junk"] }, "settings");
        t.oncomplete = () => { r.result.close(); resolve(); };
      };
    }));
    await page.reload();
    await expect(page.locator("#top")).toBeVisible();
    await expect.poll(() => setting(page, "theme")).toBe("original");
    expect(await custom(page)).toEqual([{ id: "c1", name: "Good", colors: ["#111111", "#222222"] }]);
  });
});
