import { create } from "zustand";
import { en, type Messages } from "./en";
import { zhTW } from "./zh-TW";

/** Interface languages. Traditional Chinese uses Taiwan wording, which readers in Hong Kong read easily too. */
export type Locale = "en" | "zh-TW";
/** The Settings choice: follow the browser, or one language. */
export type LangSetting = "auto" | Locale;
export const LANG_SETTINGS: LangSetting[] = ["auto", "en", "zh-TW"];

const MESSAGES: Record<Locale, Messages> = { en, "zh-TW": zhTW };

/** The language now shown. Starts as English, the language of the pre-rendered page, so the first render matches it. */
export const useLocale = create<{ locale: Locale }>(() => ({ locale: "en" }));

/** The interface language for a browser's preferred languages: the first that is Chinese or English wins.
 *  Any Chinese gets Traditional Chinese: the app is for Readmoo, a Taiwanese store, and its books are Traditional. */
export function detectLocale(langs: readonly string[]): Locale {
  for (const l of langs) {
    const x = l.toLowerCase();
    if (x === "zh" || x.startsWith("zh-")) return "zh-TW";
    if (x === "en" || x.startsWith("en-")) return "en";
  }
  return "en";
}

export function resolveLocale(setting: LangSetting | undefined, langs: readonly string[]): Locale {
  return setting === "en" || setting === "zh-TW" ? setting : detectLocale(langs);
}

/** Switches the interface to `setting`, and sets the page's `lang` (screen readers, fonts and line breaks go by it). */
export function applyLang(setting: LangSetting | undefined) {
  const langs = typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  const locale = resolveLocale(setting, langs);
  if (typeof document !== "undefined") document.documentElement.lang = locale;
  useLocale.setState({ locale });
}

type Args<V> = V extends (...a: infer A) => unknown ? A : [];
type Out<V> = V extends (...a: never[]) => infer R ? R : V;

/** The text for `key` in the current language. Text with values in it takes them as arguments: t("booksCount", 3). */
export function t<K extends keyof Messages>(key: K, ...args: Args<Messages[K]>): Out<Messages[K]> {
  const v = MESSAGES[useLocale.getState().locale][key] as unknown;
  return (typeof v === "function" ? v(...args) : v) as Out<Messages[K]>;
}

/** `t`, for components: also re-renders the component when the language changes. */
export function useT(): typeof t {
  useLocale((s) => s.locale);
  return t;
}

/** The current language as a BCP 47 tag, for dates and times. */
export const localeTag = (): Locale => useLocale.getState().locale;
