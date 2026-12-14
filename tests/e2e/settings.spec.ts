import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { bookBg, closeDrawer, currentIds, dialog, expectPage, expectPacked, feedIds, fixture, goTo, libRow, openLibrary, openLook, openSettings, rowMenu, SAMPLE, seed, state, storedSettings, toast, uploadBookBg } from "./helpers";
import { BUILTIN_PALETTES, toHex, toRgb, toned } from "../../lib/palettes";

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

  test("is short: no preview, shortcuts, blur switch or colour theme; the cursor starts collapsed", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    const body = page.locator("#setBody");
    await expect(body.locator("#mini, .mini-cap, .keys, #blurT")).toHaveCount(0);
    await expect(body).not.toContainText("Shortcuts");
    await expect(body).not.toContainText("Blur quotes");
    await expect(body).not.toContainText("A theme colours");
    const look = page.getByTestId("look-section");
    await expect(look.locator("summary")).toHaveText("Cursor");
    await expect(look).not.toHaveAttribute("open");
    await expect(page.locator(".curgrid")).toBeHidden();
    await look.locator("summary").click();
    await expect(page.locator(".curgrid")).toBeVisible();
    await expect(page.locator("#themes")).toHaveCount(0); // colour sets live in the folder Colour dialog now
    // closed again each time Settings opens
    await closeDrawer(page);
    await openSettings(page);
    await expect(page.locator(".curgrid")).toBeHidden();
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
    // the swatch opens just the background choices: no image yet, so only Upload (no New colour: colours come from the folder)
    await swatch(page, "bC").click();
    await expect(menuItems(page)).toHaveText([/Upload image/]);
    await page.keyboard.press("Escape");
    // the ⋯ menu has the same choices under Background
    await libRow(page, "book", "bC").locator("[data-more]").click();
    await menuItems(page).filter({ hasText: "Background" }).click();
    await expect(page.getByTestId("row-submenu").getByRole("menuitem")).toHaveText([/Upload image/]);
  });

  test("a book that isn't showing can get a background too", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bB");
    await openLibrary(page);
    await uploadBookBg(page, "bC", fixture("bg.jpg"));
    await expect(toast(page)).toHaveText("Background image set");
    await expect.poll(() => bgImage(page, "#library .lrow[data-id='bC'] [data-bgsw]")).toContain("data:image/jpeg");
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
    await expect(menuItems(page)).toHaveText([/Change image/, /Remove image/]);
    await page.keyboard.press("Escape");

    await uploadBookBg(page, "bC", fixture("bg.jpg")); // “Change image” works the same way
    await expect(toast(page)).toHaveText("Background image set");

    await bookBg(page, "bC", /Remove image/);
    await expect(toast(page)).toHaveText("Image removed");
    expect(await state<boolean>(page, "s => 'bgImage' in s.lib.books.find(b => b.id === 'bC')")).toBe(false);
    await expect.poll(() => bgImage(page, ".page.bgb-bC")).toContain("gradient");
    await expect(pages(page).first()).not.toHaveClass(/img/);
    await swatch(page, "bC").click();
    await expect(menuItems(page)).toHaveText([/Upload image/]);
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
    await expect.poll(() => storedSettings(page)).toEqual({ perScroll: 3, fontSize: 74, position: "center", withinBook: "chapter", cursor: "7", customPalettes: [], lang: "auto" });
  });
});

test.describe("colour sets", () => {
  type Pal = { id: string; name: string; colors: string[] };
  const custom = (page: Page) => state<Pal[]>(page, "s => s.settings.customPalettes");
  const folder = (page: Page, id: string) => state<{ color?: string; theme?: string }>(page, `s => { const f = s.lib.folders.find(f => f.id === '${id}'); return { color: f.color, theme: f.theme }; }`);
  const usesOriginal = (page: Page) => page.evaluate(() => (document.getElementById("bgStyles")!.textContent || "").includes("hsl("));
  /** Every book's and folder's rule in the page's stylesheet, and its main colour when it is a set or picked colour. */
  const rules = (page: Page) => page.evaluate(() => {
    const out: Record<string, { css: string; main: string | null }> = {};
    for (const line of (document.getElementById("bgStyles")!.textContent || "").split("\n")) {
      const m = line.match(/^\.(bg[bf]-[\w-]+)\{(.*)\}$/);
      if (m) out[m[1]] = { css: m[2], main: m[2].match(/linear-gradient\((?:\d+deg|135deg), (#[0-9a-f]{6})/)?.[1] ?? null };
    }
    return out;
  });
  const tonesOf = (id: string) => BUILTIN_PALETTES.find((p) => p.id === id)!.colors.map((c) => toHex(toned(c)));
  /** Opens a folder's Colour dialog from its ⋯ menu in the Library. */
  const openColour = async (page: Page, id = "fA") => {
    if (!(await page.locator("#library").evaluate((el) => el.classList.contains("open")))) await openLibrary(page);
    await rowMenu(page, "folder", id, /Colour/);
    await expect(dialog(page).locator("h3")).toHaveText("Folder colour");
  };
  const set = (page: Page, id: string) => page.locator(`.overlay [data-theme='${id}']`);
  const stripColours = (page: Page, id: string) => set(page, id).locator(".strip i").evaluateAll((els) => els.map((e) => getComputedStyle(e).backgroundColor));
  const rgb = (c: string) => `rgb(${toRgb(c).join(", ")})`;
  /** Makes a set through “＋ New colour set” in the folder dialog; ends back in the folder dialog. */
  const newSet = async (page: Page, name: string, colors: string[]) => {
    await page.locator(".overlay [data-set-new]").click();
    await expect(dialog(page).locator("h3")).toHaveText("New colour set");
    await page.fill("#palName", name);
    for (let i = 0; i < colors.length; i++) {
      if (i >= 2) await dialog(page).locator("[data-padd]").click();
      await page.fill(`[data-ph='${i}']`, colors[i]);
    }
    await dialog(page).locator("[data-ok]").click();
    await expect(dialog(page).locator("h3")).toHaveText("Folder colour");
  };

  test("Settings no longer has a colour theme; its section is just the cursor", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await openLook(page);
    await expect(page.getByTestId("look-section").locator("summary")).toHaveText("Cursor");
    await expect(page.locator("#themes, [data-theme], [data-theme-new]")).toHaveCount(0);
    expect(await state<Record<string, unknown>>(page, "s => s.settings")).not.toHaveProperty("theme");
    expect(await usesOriginal(page)).toBe(true); // every book keeps its own random gradient
  });

  test("the folder Colour dialog shows one row per set: its name and a strip of its five colours", async ({ page }) => {
    await seed(page);
    await openColour(page);
    await expect(page.locator(".overlay .themeopt .tn")).toHaveText(BUILTIN_PALETTES.map((p) => p.name));
    for (const p of BUILTIN_PALETTES) expect(await stripColours(page, p.id)).toEqual(p.colors.map(rgb));
    await expect(page.locator(".overlay .themeopt[aria-checked='true']")).toHaveCount(0); // nothing chosen yet
    await expect(dialog(page).getByTestId("folder-color-state")).toHaveText("Automatic colour");
    await expect(page.locator(".overlay [data-set-edit], .overlay [data-set-del]")).toHaveCount(0); // built-in sets can't be changed
    await expect(page.locator(".overlay [data-fc]")).toHaveCount(0); // no single swatches any more
    // the colour picker and the code box are still there
    await expect(dialog(page).locator("[data-fc-pick]")).toBeVisible();
    await expect(dialog(page).locator("[data-fc-hex]")).toBeVisible();
  });

  test("a set chosen for a folder colours every book in it; other books, and pictures, are untouched", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bA"); // bA is in fA
    const before = await rules(page);
    await openColour(page, "fA");
    await set(page, "plants").click();
    await expect(set(page, "plants")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator(".overlay .themeopt[aria-checked='true']")).toHaveCount(1);
    await expect(dialog(page).getByTestId("folder-color-state")).toHaveText("Plants");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("“自然觀察” now uses the Plants colours");
    expect(await folder(page, "fA")).toEqual({ theme: "plants" });
    const after = await rules(page);
    expect(tonesOf("plants")).toContain(after["bgb-bA"].main); // the book in the folder
    expect(tonesOf("plants")).toContain(after["bgf-fA"].main); // the folder's own swatch
    expect(after["bgb-bB"]).toEqual(before["bgb-bB"]); // books elsewhere keep theirs
    expect(after["bgb-bC"]).toEqual(before["bgb-bC"]);
    // the page in the feed shows it
    expect(await bgImage(page, ".page.bgb-bA")).toContain(rgb(after["bgb-bA"].main!));
    // reopening shows the choice; Use automatic undoes it
    await openColour(page, "fA");
    await expect(set(page, "plants")).toHaveAttribute("aria-checked", "true");
    await dialog(page).locator("[data-fc-auto]").click();
    expect(await folder(page, "fA")).toEqual({});
    expect((await rules(page))["bgb-bA"]).toEqual(before["bgb-bA"]);
  });

  test("a book with an uploaded picture keeps it when its folder gets a set", async ({ page }) => {
    await seed(page);
    await goTo(page, "book", "bA");
    await uploadBookBg(page, "bA", fixture("bg.jpg"));
    await expect(toast(page)).toHaveText("Background image set");
    await openColour(page, "fA");
    await set(page, "water").click();
    await dialog(page).locator("[data-ok]").click();
    expect((await rules(page))["bgb-bA"].css).toContain("data:image/jpeg");
    await bookBg(page, "bA", /Remove image/); // without the picture, it follows the folder
    await expect.poll(async () => tonesOf("water").includes((await rules(page))["bgb-bA"].main!)).toBe(true);
  });

  test("one colour for the folder colours all its books; a set and a colour replace each other", async ({ page }) => {
    await seed(page);
    await openColour(page, "fA");
    await set(page, "earth").click();
    await dialog(page).locator("[data-fc-hex]").fill("#3F5346"); // typing a colour unchooses the set
    await expect(page.locator(".overlay .themeopt[aria-checked='true']")).toHaveCount(0);
    await expect(dialog(page).getByTestId("folder-color-state")).toHaveText("New colour");
    await dialog(page).locator("[data-fc-hex]").press("Enter");
    expect(await folder(page, "fA")).toEqual({ color: "#3f5346" });
    const r = await rules(page);
    expect(r["bgb-bA"].main).toBe("#3f5346"); // the book in the folder takes the colour
    expect(r["bgf-fA"].main).toBe("#3f5346"); // and so does the folder's swatch
    // a bad code is refused and the dialog stays open
    await openColour(page, "fA");
    await expect(dialog(page).getByTestId("folder-color-state")).toHaveText("Current colour");
    await dialog(page).locator("[data-fc-hex]").fill("nope");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toContainText("is not a colour");
    // choosing a set empties the code box, and saving replaces the colour
    await set(page, "stone").click();
    await expect(dialog(page).locator("[data-fc-hex]")).toHaveValue("");
    await dialog(page).locator("[data-ok]").click();
    expect(await folder(page, "fA")).toEqual({ theme: "stone" });
  });

  test("Cancel and Esc change nothing", async ({ page }) => {
    await seed(page);
    await openColour(page, "fB");
    await set(page, "accents").click();
    await dialog(page).locator("[data-x]").click();
    expect(await folder(page, "fB")).toEqual({});
    await openColour(page, "fB");
    await set(page, "accents").click();
    await page.keyboard.press("Escape");
    await expect(page.locator(".overlay")).toHaveCount(0);
    expect(await folder(page, "fB")).toEqual({});
  });

  test("add your own set from the dialog: it shows up as a row at once, ready to choose", async ({ page }) => {
    await seed(page);
    await openColour(page);
    await page.locator(".overlay [data-set-new]").click();
    await expect(page.locator("#palName")).toBeFocused();
    await expect(page.locator("#palRows .palrow")).toHaveCount(2);
    await expect(dialog(page).locator("p, .palhint")).toHaveCount(0); // no help text: the editor explains itself
    await dialog(page).locator("[data-x]").click(); // Cancel adds nothing, and the folder dialog is still open
    await expect(dialog(page).locator("h3")).toHaveText("Folder colour");
    expect(await custom(page)).toEqual([]);

    await newSet(page, "  Autumn ", ["#7a3b1e", "C28A2B", "#345"]);
    await expect(toast(page)).toHaveText("Colour set “Autumn” saved");
    const sets = await custom(page);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ name: "Autumn", colors: ["#7a3b1e", "#c28a2b", "#334455"] });
    const id = sets[0].id;
    await expect(page.locator(".overlay .themeopt .tn").last()).toHaveText("Autumn"); // after the built-in sets
    expect(await stripColours(page, id)).toEqual(["#7a3b1e", "#c28a2b", "#334455"].map(rgb));
    await expect(page.locator(`.overlay [data-set-edit='${id}']`)).toBeVisible();
    await expect(page.locator(`.overlay [data-set-del='${id}']`)).toBeVisible();
    expect(await usesOriginal(page)).toBe(true); // a new set changes no colours by itself
    await set(page, id).click();
    await dialog(page).locator("[data-ok]").click();
    expect(await folder(page, "fA")).toEqual({ theme: id });
    const tones = ["#7a3b1e", "#c28a2b", "#334455"].map((c) => toHex(toned(c)));
    expect(tones).toContain((await rules(page))["bgb-bA"].main);
  });

  test("the set editor: colour picker, add and remove rows, 2 to 6 colours", async ({ page }) => {
    await seed(page);
    await openColour(page);
    await page.locator(".overlay [data-set-new]").click();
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
    await openColour(page);
    await page.locator(".overlay [data-set-new]").click();
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("Give the colour set a name.");
    await page.fill("#palName", "earth");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("There is already a colour set called “earth”.");
    await page.fill("#palName", "Mine");
    await page.fill("[data-ph='1']", "#12zz");
    await page.keyboard.press("Enter"); // Enter saves, like the button
    await expect(toast(page)).toHaveText("“#12zz” is not a colour. Use a hex code like #A65F45.");
    await expect(page.locator(".overlay")).toHaveCount(2); // the set editor, over the folder dialog
    expect(await custom(page)).toEqual([]);
    await page.fill("[data-ph='1']", "#1234aa");
    await page.keyboard.press("Enter");
    await expect(page.locator(".overlay")).toHaveCount(1);
    expect((await custom(page)).map((p) => p.name)).toEqual(["Mine"]);
  });

  test("edit a set of your own: folders using it follow the edit", async ({ page }) => {
    await seed(page);
    await openColour(page);
    await newSet(page, "Autumn", ["#7a3b1e", "#c28a2b"]);
    const id = (await custom(page))[0].id;
    await set(page, id).click();
    await dialog(page).locator("[data-ok]").click();
    await openColour(page);
    await page.click(`[data-set-edit='${id}']`);
    await expect(dialog(page).locator("h3")).toHaveText("Edit colour set");
    await expect(page.locator("#palName")).toHaveValue("Autumn");
    await expect(page.locator("[data-ph='0']")).toHaveValue("#7a3b1e");
    await page.fill("#palName", "Late autumn");
    await page.fill("[data-ph='0']", "#203040");
    await page.fill("[data-ph='1']", "#304050");
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("Colour set “Late autumn” saved");
    expect(await custom(page)).toEqual([{ id, name: "Late autumn", colors: ["#203040", "#304050"] }]);
    await expect(set(page, id).locator(".tn")).toHaveText("Late autumn");
    await expect.poll(async () => ["#203040", "#304050"].includes((await rules(page))["bgb-bA"].main!)).toBe(true);
    // keeping its own name is not "a taken name"
    await page.click(`[data-set-edit='${id}']`);
    await dialog(page).locator("[data-ok]").click();
    await expect(page.locator(".overlay")).toHaveCount(1);
  });

  test("delete a set of your own: cancel keeps it; folders that used it go back to automatic", async ({ page }) => {
    await seed(page);
    const before = await rules(page);
    await openColour(page, "fB");
    await newSet(page, "Autumn", ["#7a3b1e", "#c28a2b"]);
    const id = (await custom(page))[0].id;
    await set(page, id).click();
    await dialog(page).locator("[data-ok]").click();
    expect(await folder(page, "fB")).toEqual({ theme: id });

    await openColour(page, "fA");
    await page.click(`[data-set-del='${id}']`);
    await expect(dialog(page).locator("h3")).toHaveText("Delete this colour set?");
    await dialog(page).getByRole("button", { name: "Cancel" }).click();
    expect(await custom(page)).toHaveLength(1);
    await page.click(`[data-set-del='${id}']`);
    await dialog(page).locator("[data-ok]").click();
    await expect(toast(page)).toHaveText("Colour set deleted");
    await expect(set(page, id)).toHaveCount(0);
    expect(await custom(page)).toEqual([]);
    expect(await folder(page, "fB")).toEqual({});
    expect((await rules(page))["bgb-bB"]).toEqual(before["bgb-bB"]);
  });

  test("sets and folder choices survive a reload; an old app-wide theme is dropped, and so are broken sets", async ({ page }) => {
    await seed(page);
    await openColour(page);
    await newSet(page, "Autumn", ["#7a3b1e", "#c28a2b"]);
    const id = (await custom(page))[0].id;
    await set(page, "earth").click();
    await dialog(page).locator("[data-ok]").click();
    await expect.poll(async () => ((await storedSettings(page))?.customPalettes as Pal[]).length).toBe(1);
    const r = await rules(page);
    await page.reload();
    await expect(page.locator(".page[data-pi]")).toHaveCount(63);
    expect(await custom(page)).toEqual([{ id, name: "Autumn", colors: ["#7a3b1e", "#c28a2b"] }]);
    expect(await folder(page, "fA")).toEqual({ theme: "earth" });
    expect(await rules(page)).toEqual(r);
    await openColour(page);
    await expect(set(page, "earth")).toHaveAttribute("aria-checked", "true");
    await expect(set(page, id).locator(".tn")).toHaveText("Autumn");

    await page.evaluate(() => new Promise<void>((resolve, reject) => {
      const r = indexedDB.open("readmoo-highlights", 1);
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const t = r.result.transaction("kv", "readwrite");
        t.objectStore("kv").put({ theme: "water", customPalettes: [{ id: "c1", name: "Good", colors: ["#111111", "#222222"] }, { id: "c2", name: "One colour", colors: ["#111111"] }, "junk"] }, "settings");
        t.oncomplete = () => { r.result.close(); resolve(); };
      };
    }));
    await page.reload();
    await expect(page.locator("#top")).toBeVisible();
    await expect.poll(() => custom(page)).toEqual([{ id: "c1", name: "Good", colors: ["#111111", "#222222"] }]);
    expect(await state<Record<string, unknown>>(page, "s => s.settings")).not.toHaveProperty("theme");
  });
});
