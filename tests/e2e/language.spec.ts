import { test, expect } from "@playwright/test";
import { open, openSettings, seed, storedSettings } from "./helpers";

// The interface language: English or Traditional Chinese, from the browser or chosen in Settings.
// (Other tests run with the browser's default English, so their English labels stay valid.)

test.describe("in a Traditional Chinese browser", () => {
  test.use({ locale: "zh-TW" });

  test("the welcome screen and top bar are in Chinese, and the page says so", async ({ page }) => {
    await open(page);
    await expect(page.locator("#welcome h1")).toHaveText("匯入你的 Readmoo 劃線");
    await expect(page.locator("#setBtn")).toHaveAttribute("aria-label", "設定");
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-TW");
    await expect(page.locator("#welcome")).not.toContainText("CSV 沒有書名"); // the import tips are gone
  });

  test("Settings can switch to English, and the choice is kept", async ({ page }) => {
    await seed(page);
    await openSettings(page);
    await expect(page.locator("#settings h2")).toHaveText("設定");
    // two choices, no "Auto": the language the browser picked shows as chosen
    await expect(page.locator("#segLang button")).toHaveCount(2);
    await expect(page.locator("#segLang [data-v='zh-TW']")).toHaveAttribute("aria-checked", "true");
    await page.locator("#segLang [data-v='en']").click();
    await expect(page.locator("#settings h2")).toHaveText("Settings");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect.poll(async () => ((await storedSettings(page)) as { lang?: string }).lang).toBe("en");
    await page.reload();
    await expect(page.locator(".page[data-pi]").first()).toBeVisible();
    await expect(page.locator("#setBtn")).toHaveAttribute("aria-label", "Settings");
  });
});

test("an English browser can choose Chinese; quotes stay marked as Chinese either way", async ({ page }) => {
  await seed(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator(".quote").first()).toHaveAttribute("lang", "zh-Hant");
  await openSettings(page);
  await page.locator("#segLang [data-v='zh-TW']").click();
  await expect(page.locator("#segLang [data-v='zh-TW']")).toHaveAttribute("aria-checked", "true");
  await expect(page.locator("#settings .lbl").first()).toContainText("每頁劃線數");
  await expect(page.locator("#feed")).toHaveAttribute("aria-label", "劃線");
});
