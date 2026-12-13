import { afterEach, describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { zhTW } from "@/lib/i18n/zh-TW";
import { detectLocale, resolveLocale, t, useLocale } from "@/lib/i18n";
import { readmooRows, titleFromFilename } from "@/lib/csv";

afterEach(() => useLocale.setState({ locale: "en" }));

describe("message files", () => {
  it("zh-TW has exactly the English keys, each the same kind (text or function)", () => {
    expect(Object.keys(zhTW).sort()).toEqual(Object.keys(en).sort());
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      expect(typeof zhTW[k], k).toBe(typeof en[k]);
      if (typeof en[k] === "function") expect((zhTW[k] as (...a: never[]) => unknown).length, k).toBe((en[k] as (...a: never[]) => unknown).length);
    }
  });
  it("no zh-TW text is left in English or Simplified", () => {
    const simplified = /[这们说时为个书来过还没设删]/; // common characters that differ in Simplified
    for (const [k, v] of Object.entries(zhTW)) {
      if (typeof v !== "string") continue;
      expect(v, `${k} is still the English text`).not.toBe((en as Record<string, unknown>)[k]);
      expect(simplified.test(v), `${k}: ${v}`).toBe(false);
    }
  });
});

describe("choosing the language", () => {
  it("any Chinese gets Traditional Chinese; the first Chinese or English preference wins", () => {
    expect(detectLocale(["zh-TW", "en"])).toBe("zh-TW");
    expect(detectLocale(["zh-HK"])).toBe("zh-TW");
    expect(detectLocale(["zh-Hant-MO"])).toBe("zh-TW");
    expect(detectLocale(["zh"])).toBe("zh-TW");
    expect(detectLocale(["fr", "zh-CN"])).toBe("zh-TW");
    expect(detectLocale(["en-GB", "zh-TW"])).toBe("en");
    expect(detectLocale(["ja", "fr"])).toBe("en");
    expect(detectLocale([])).toBe("en");
  });
  it("a chosen language wins over the browser's", () => {
    expect(resolveLocale("en", ["zh-TW"])).toBe("en");
    expect(resolveLocale("zh-TW", ["en-US"])).toBe("zh-TW");
    expect(resolveLocale("auto", ["zh-HK"])).toBe("zh-TW");
    expect(resolveLocale(undefined, ["en-US"])).toBe("en");
  });
});

describe("t", () => {
  it("follows the current language, with values filled in", () => {
    expect(t("booksCount", 3)).toBe("Books · 3");
    expect(t("filterSummary", 1, 2)).toBe("1 book · 2 highlights match");
    useLocale.setState({ locale: "zh-TW" });
    expect(t("booksCount", 3)).toBe("書籍 · 3");
    expect(t("movedBook", "山頂小屋", null)).toBe("已將「山頂小屋」移到最上層");
    expect(t("paletteName", "plants", "Plants")).toBe("植物");
    expect(t("paletteName", "c123", "我的色組")).toBe("我的色組");
  });
  it("errors from the library code come in the current language", () => {
    useLocale.setState({ locale: "zh-TW" });
    expect(() => readmooRows("")).toThrow("檔案是空的。");
    expect(titleFromFilename(".csv")).toBe("未命名書籍");
  });
});
