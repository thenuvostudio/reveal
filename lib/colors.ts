import type { Book, Folder, Library } from "./types";
import { mix, normalizeHex, toHex, toned } from "./palettes";
import { SAFE_BG_IMAGE } from "./library";

export function hash(s: string): number {
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0)!; h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Small seeded PRNG (mulberry32), so colours and shuffles are repeatable. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export interface Gradient { c1: string; c2: string; css: string }
export function gradientFor(key: string): Gradient {
  const r = rng(hash(key));
  let h1 = Math.floor(r() * 360);
  if (h1 > 42 && h1 < 110) h1 = (h1 + 120) % 360; // skip muddy olive hues
  const h2 = (h1 + 25 + r() * 60) % 360, h3 = (h1 + 180 + r() * 60) % 360, ang = Math.floor(r() * 360);
  const c1 = `hsl(${h1} ${55 + r() * 20}% ${30 + r() * 10}%)`, c2 = `hsl(${h2} ${55 + r() * 20}% ${22 + r() * 12}%)`;
  return {
    c1, c2,
    css: `radial-gradient(circle at ${20 + r() * 60}% ${15 + r() * 50}%, hsl(${h3} 80% 60% / .45), transparent 55%), radial-gradient(circle at ${r() * 100}% 100%, hsl(${h2} 85% 55% / .35), transparent 50%), linear-gradient(${ang}deg, ${c1}, ${c2})`,
  };
}
/** A gradient from one colour the reader picked: the colour itself (deepened if needed so white text stays readable),
 *  a lighter glow and a darker corner, so it reads as the same family of swatches as the automatic ones. */
export function colorGradient(hex: string): Gradient {
  const main = toned(hex), light = mix(main, [255, 255, 255], 0.3), dark = mix(main, [0, 0, 0], 0.3);
  const c1 = toHex(main), c2 = toHex(mix(main, [0, 0, 0], 0.18));
  return { c1, c2, css: `radial-gradient(circle at 30% 20%, ${toHex(light)}73, transparent 55%), radial-gradient(circle at 80% 100%, ${toHex(dark)}59, transparent 50%), linear-gradient(135deg, ${c1}, ${c2})` };
}
const keyOf = (kind: "b" | "f", ent: Book | Folder) => kind + ent.id + ((ent as Book).bgSeed || ""); // only books have a seed
/** A book's or folder's automatic gradient. */
export const gradOf = (kind: "b" | "f", ent: Book | Folder) => gradientFor(keyOf(kind, ent));
/** A new background seed for a book, which gives it another automatic gradient. */
export const rerollSeed = () => Math.random().toString(36).slice(2, 8);

/** CSS-safe class suffix for an id. */
export const cls = (id: string) => String(id).replace(/[^\w-]/g, "_");
/** Under a picture: about the tone of a darkened photo. */
const IMAGE_TONE = "#2b2622";
/** A quoted CSS url(). Quotes, backslashes and every control character (any line break ends a CSS string early,
 *  and what follows would be read as new rules) are removed. validateLib already accepts only data: images. */
export const cssUrl = (u: string) => `url("${String(u).replace(/["\\\u0000-\u001f\u007f]/g, "")}")`;
/** One rule per book/folder, so big image data-URLs live in a single <style> instead of on every page. */
export function bgStyles(lib: Library): string {
  let css = "";
  // background-color: the gradient's average tone. The feed shows it behind a page the browser hasn't painted yet.
  lib.books.forEach((b) => {
    if (b.bgImage && SAFE_BG_IMAGE.test(b.bgImage)) { css += `.bgb-${cls(b.id)}{background-image:${cssUrl(b.bgImage)};background-color:${IMAGE_TONE}}\n`; return; }
    const g = gradOf("b", b);
    css += `.bgb-${cls(b.id)}{background-image:${g.css};background-color:color-mix(in srgb, ${g.c1}, ${g.c2})}\n`;
  });
  // folders only have a swatch in lists: the colour the reader picked, else an automatic gradient
  lib.folders.forEach((f) => {
    const hex = normalizeHex(f.color);
    css += `.bgf-${cls(f.id)}{background-image:${(hex ? colorGradient(hex) : gradOf("f", f)).css}}\n`;
  });
  return css;
}
