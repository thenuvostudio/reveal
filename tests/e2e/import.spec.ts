import { test, expect } from "@playwright/test";
import { CSV_A, CSV_B, dismissHop, fixture, hopMessages, importBoth, open, pageCount, recordHop, SAMPLE, seed, state } from "./helpers";
import { readFileSync } from "node:fs";

test.describe("welcome screen", () => {
  test("shows on an empty library, hides the bar and ruler", async ({ page }) => {
    await open(page);
    await expect(page.locator("#welcome")).toBeVisible();
    await expect(page.locator("body")).toHaveClass(/empty/);
    await expect(page.locator("#bar")).toBeHidden();
    await expect(page.locator("#centerBar")).toBeHidden();
  });
  test("“Choose CSV files” opens the file chooser", async ({ page }) => {
    await open(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#welcome [data-act=import]")]);
    expect(chooser.isMultiple()).toBe(true);
  });
  test("“open an existing library file” loads a library file", async ({ page }) => {
    await page.addInitScript((content) => {
      const w = window as unknown as Record<string, unknown>;
      w.showSaveFilePicker = async () => ({});
      w.showOpenFilePicker = async () => [{ name: "mylib.json", async getFile() { return new File([content], "mylib.json"); }, async requestPermission() { return "granted"; }, async queryPermission() { return "granted"; }, async createWritable() { return { async write() {}, async close() {} }; } }];
    }, readFileSync(fixture("library-sample.json"), "utf8"));
    await open(page);
    await page.click("#welcome [data-act=open-or-restore]");
    await expect(page.locator(".page[data-pi]")).toHaveCount(63);
  });
});

test.describe("import dialog", () => {
  test("shows counts per file, lets you rename, imports with the jumping chameleon", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#csvInput", [CSV_A, CSV_B]);
    await expect(page.locator(".imp-row [data-info='0']")).toHaveText("35 highlights · 35 new · new book");
    await expect(page.locator(".imp-row [data-info='1']")).toHaveText("25 highlights · 25 new · new book");
    await page.fill("input[data-i='0']", "峰頂小屋");
    await page.fill("input[data-i='1']", "串珠手記");
    await recordHop(page);
    await page.click(".modal [data-ok]");
    await expect.poll(() => hopMessages(page), { timeout: 5000 }).toEqual(["Importing your highlights…", "+60 new highlights 🎉"]);
    await expect(page.getByTestId("hop")).toBeHidden({ timeout: 5000 }); // goes away by itself
    expect(await state<number>(page, "s => s.lib.highlights.length")).toBe(60);
    // opens the last imported book
    await expect(page.getByTestId("progress")).toHaveText("串珠手記");
    expect(await pageCount(page)).toBe(25);
  });
  test("highlights Readmoo cut short are tagged #truncated, and a window explains it after the chameleon", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#csvInput", [CSV_A, CSV_B]); // 1 + 4 highlights Readmoo cut at 150 characters
    await page.fill("input[data-i='0']", "峰頂小屋");
    await page.fill("input[data-i='1']", "串珠手記");
    await page.click(".modal [data-ok]");
    const popup = page.getByTestId("trunc-popup");
    // the chameleon says nothing about it, and the window waits until it has gone
    await expect(page.getByTestId("hop-msg")).toHaveText("+60 new highlights 🎉", { timeout: 5000 });
    await expect(page.getByTestId("hop")).not.toContainText("cut short");
    await expect(popup).toHaveCount(0);
    await expect(page.getByTestId("hop")).toBeHidden({ timeout: 5000 });
    await expect(popup).toBeVisible();
    await expect(popup.locator("h3")).toHaveText("Some highlights were cut short");
    await expect(page.getByTestId("trunc-count")).toHaveText("5 highlights in this import were cut short and tagged #truncated.");
    await expect(popup).toContainText("cut short by Readmoo's CSV export, which keeps only the first 150 characters");
    expect(await state<string[]>(page, "s => s.lib.highlights.filter(h => h.tags.includes('truncated')).map(h => [...h.text].length + ':' + h.text.slice(-3))"))
      .toEqual(Array(5).fill("153:..."));
    expect(await state<number>(page, "s => s.lib.highlights.filter(h => h.tags.length).length")).toBe(5); // nothing else tagged
    // "Show them" opens the #truncated tag
    await popup.locator("[data-show]").click();
    await expect(popup).toHaveCount(0);
    expect(await state<unknown>(page, "s => [s.mode.type, s.mode.id]")).toEqual(["tag", "truncated"]);
    await expect(page.locator(".slot[data-id]")).toHaveCount(5);
    await expect(page.locator(".slot[data-id] .trunc").first()).toHaveAttribute("title", /first 150 characters/);
    // the Library lists the tag without the old help text under it
    await page.click("#brandBtn");
    await expect(page.locator("#library .lrow.tag[data-id='truncated'] .c")).toHaveText("5");
    await expect(page.locator("#library")).not.toContainText("cut short by Readmoo");
  });
  test("the cut-short window closes with OK or Esc, and also comes after a clicked-away chameleon", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#csvInput", [CSV_A]); // 1 cut short
    await page.click(".modal [data-ok]");
    await dismissHop(page);
    const popup = page.getByTestId("trunc-popup");
    await expect(page.getByTestId("trunc-count")).toHaveText("1 highlight in this import was cut short and tagged #truncated.");
    await page.keyboard.press("Escape");
    await expect(popup).toHaveCount(0);
    expect(await state<string>(page, "s => s.mode.type")).toBe("book"); // stays on the imported book
  });
  test("an import with nothing cut shows no window", async ({ page }) => {
    await open(page);
    const csv = "章節,劃線時間,劃線內容,註記\n1,2025-01-01 10:00,一句完整的話……,\n";
    await page.setInputFiles("#csvInput", { name: "short.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.click(".modal [data-ok]");
    await expect(page.getByTestId("hop-msg")).toHaveText("+1 new highlight 🎉", { timeout: 5000 });
    await expect(page.getByTestId("hop")).toBeHidden({ timeout: 5000 });
    await page.waitForTimeout(300);
    await expect(page.getByTestId("trunc-popup")).toHaveCount(0);
    expect(await state<string[]>(page, "s => s.lib.highlights[0].tags")).toEqual([]);
    await expect(page.locator(".slot[data-id] .trunc")).toHaveCount(0);
  });
  test("restoring a backup that has #truncated highlights shows no window", async ({ page }) => {
    await open(page);
    const lib = JSON.parse(readFileSync(SAMPLE, "utf8"));
    lib.highlights[0].tags = ["truncated"];
    await page.setInputFiles("#jsonInput", { name: "backup.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(lib)) });
    await expect(page.locator(".slot[data-id]").first()).toBeVisible();
    await page.waitForTimeout(500);
    await expect(page.getByTestId("hop")).toHaveCount(0);
    await expect(page.getByTestId("trunc-popup")).toHaveCount(0);
  });

  test("Cancel imports nothing", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#csvInput", [CSV_A]);
    await page.click(".modal [data-x]");
    await expect(page.locator(".overlay")).toHaveCount(0);
    expect(await state<number>(page, "s => s.lib.highlights.length")).toBe(0);
    await expect(page.locator("#welcome")).toBeVisible();
  });
  test("a file that isn't a Readmoo export is reported, the rest still imports", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#csvInput", [{ name: "other.csv", mimeType: "text/csv", buffer: Buffer.from("name,age\nA,1\n") }, { name: "peaks.csv", mimeType: "text/csv", buffer: readFileSync(CSV_A) }]);
    await expect(page.locator(".imp-row.err")).toContainText("Doesn't look like a Readmoo export");
    await page.click(".modal [data-ok]");
    await dismissHop(page);
    expect(await state<number>(page, "s => s.lib.highlights.length")).toBe(35);
  });
  test("only non-CSV files: friendly message", async ({ page }) => {
    await open(page);
    await page.setInputFiles("#csvInput", [{ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hi") }]);
    await expect(page.getByTestId("toast")).toHaveText("Please choose .csv files exported from Readmoo.");
  });
  test("rows a file lists twice are counted as repeats, not as already in the library", async ({ page }) => {
    await open(page);
    const csv = "章節,劃線時間,劃線內容,註記\n1,2025-01-01 10:00,同一句話。,\n1,2025-01-01 10:00,同一句話。,\n1,2025-01-01 10:05,另一句。,\n";
    await page.setInputFiles("#csvInput", { name: "twice.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(page.locator("[data-info='0']")).toHaveText("3 highlights · 2 new · 1 repeated in your files · new book");
    await page.click(".modal [data-ok]");
    await expect(page.locator(".hop .sub")).toHaveText("1 repeated in your files was skipped", { timeout: 5000 });
    await expect(page.getByTestId("hop")).not.toContainText("already in your library");
    expect(await state<number>(page, "s => s.lib.highlights.length")).toBe(2);
  });
  test("two files with the same book title: the dialog says so, and the overlap counts as repeats", async ({ page }) => {
    await open(page);
    const csv = readFileSync(CSV_A);
    await page.setInputFiles("#csvInput", [{ name: "peak.csv", mimeType: "text/csv", buffer: csv }, { name: "peak again.csv", mimeType: "text/csv", buffer: csv }]);
    await page.fill("input[data-i='0']", "峰頂小屋");
    await page.fill("input[data-i='1']", "峰頂小屋");
    await expect(page.locator("[data-info='0']")).toHaveText("35 highlights · 35 new · new book");
    await expect(page.locator("[data-info='1']")).toHaveText("35 highlights · 0 new · 35 repeated in your files · same book as “peak.csv”");
    await page.click(".modal [data-ok]");
    await expect(page.locator(".hop .sub")).toHaveText("35 repeated in your files were skipped", { timeout: 5000 });
    expect(await state<number>(page, "s => s.lib.highlights.length")).toBe(35);
  });
  test("re-importing the same file adds nothing and says so", async ({ page }) => {
    await open(page);
    await importBoth(page);
    await page.setInputFiles("#csvInput", [CSV_A]);
    await page.fill("input[data-i='0']", "峰頂小屋");
    await expect(page.locator("[data-info='0']")).toHaveText("35 highlights · 0 new · 35 already in library · adds to existing book");
    await recordHop(page);
    await page.click(".modal [data-ok]");
    await expect.poll(() => hopMessages(page), { timeout: 5000 }).toContain("Already up to date");
    await expect.poll(() => page.evaluate(() => document.querySelector(".hop .sub")?.textContent ?? "(gone)"), { timeout: 5000 })
      .toMatch(/35 already in your library were skipped|\(gone\)/);
    expect(await state<number>(page, "s => s.lib.highlights.length")).toBe(60);
  });
  test("new books can go straight into a folder", async ({ page }) => {
    await seed(page);
    await page.setInputFiles("#csvInput", [{ name: "new.csv", mimeType: "text/csv", buffer: readFileSync(CSV_A) }]);
    await page.fill("input[data-i='0']", "A brand new book");
    // the info lines span the row's width (not squeezed into the round ⓘ-button style)
    for (const sel of [".imp-row .imp-info >> nth=0", ".imp-row [data-info='0']"]) {
      const [row, info] = await Promise.all([page.locator(".imp-row").first().boundingBox(), page.locator(sel).boundingBox()]);
      expect(info!.width).toBeGreaterThan(row!.width / 2);
    }
    await page.selectOption("#impFolder", "fB");
    await page.click(".modal [data-ok]");
    await dismissHop(page);
    expect(await state<string>(page, "s => s.lib.books.find(b => b.title === 'A brand new book').folderId")).toBe("fB");
  });
  test("dropping a CSV onto the window opens the import dialog", async ({ page }) => {
    await open(page);
    const text = readFileSync(CSV_A, "utf8");
    const dt = await page.evaluateHandle((t) => { const d = new DataTransfer(); d.items.add(new File([t], "dropped.csv", { type: "text/csv" })); return d; }, text);
    await page.dispatchEvent("body", "dragenter", { dataTransfer: dt });
    await expect(page.locator("body")).toHaveClass(/dragging/);
    await page.dispatchEvent("body", "drop", { dataTransfer: dt });
    await expect(page.locator(".imp-row [data-info='0']")).toHaveText("35 highlights · 35 new · new book");
    await expect(page.locator("body")).not.toHaveClass(/dragging/);
  });
  test("the Import button opens the file chooser", async ({ page }) => {
    await seed(page);
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.click("#importBtn")]);
    expect(chooser.isMultiple()).toBe(true);
  });
});
