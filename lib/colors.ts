import type { Book, Folder, Library } from "./types";
import { findPalette, mix, normalizeHex, toHex, toned, type Palette } from "./palettes";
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
/** Which colour of the set this key gets as its main colour. */
export const paletteIndex = (p: Palette, key: string) => hash(key) % p.colors.length;
/** A gradient built only from a colour set: the key's own colour, blended with its neighbours in the set.
 *  Every colour is toned down just enough for white text to stay readable. */
export function paletteGradient(p: Palette, key: string): Gradient {
  const n = p.colors.length, i = paletteIndex(p, key), r = rng(hash(key + "|theme"));
  const main = toned(p.colors[i]), second = toned(p.colors[(i + 1) % n]), third = toned(p.colors[(i + 2) % n]);
  const c1 = toHex(main), c2 = toHex(mix(mix(main, second, 0.35), [0, 0, 0], 0.22));
  const ang = Math.floor(r() * 360);
  return {
    c1, c2,
    css: `radial-gradient(circle at ${Math.round(20 + r() * 60)}% ${Math.round(15 + r() * 50)}%, ${toHex(second)}73, transparent 55%), radial-gradient(circle at ${Math.round(r() * 100)}% 100%, ${toHex(third)}59, transparent 50%), linear-gradient(${ang}deg, ${c1}, ${c2})`,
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
/** Whether a folder has a colour or a colour set of its own (a set that was deleted doesn't count). */
const chose = (f: Folder, custom: Palette[]) => !!normalizeHex(f.color) || !!findPalette(f.theme, custom);
/** The folder whose choice a book follows: the nearest one above it with a colour or a colour set of its own. */
export function colourSource(lib: Library, book: Book, custom: Palette[] = []): Folder | undefined {
  const seen = new Set<string>();
  for (let id = book.folderId; id && !seen.has(id); ) {
    seen.add(id);
    const f = lib.folders.find((x) => x.id === id);
    if (!f) return undefined;
    if (chose(f, custom)) return f;
    id = f.parentId;
  }
  return undefined;
}
/** A folder's choice as a gradient for `kind`+`ent`: its colour, or that thing's own colour of its set; null if it has neither. */
function chosenGradient(f: Folder, kind: "b" | "f", ent: Book | Folder, custom: Palette[]): Gradient | null {
  const hex = normalizeHex(f.color);
  if (hex) return colorGradient(hex);
  const p = findPalette(f.theme, custom);
  return p ? paletteGradient(p, keyOf(kind, ent)) : null;
}
/** A book's gradient: from the nearest folder above it with a colour or set, else its automatic one. */
export function bookGradient(lib: Library, b: Book, custom: Palette[] = []): Gradient {
  const f = colourSource(lib, b, custom);
  return (f && chosenGradient(f, "b", b, custom)) || gradOf("b", b);
}
/** A folder's swatch: its own colour or set, else its automatic gradient. */
export const folderGradient = (f: Folder, custom: Palette[] = []): Gradient => chosenGradient(f, "f", f, custom) || gradOf("f", f);

/** CSS-safe class suffix for an id. */
export const cls = (id: string) => String(id).replace(/[^\w-]/g, "_");
/** Under a picture: about the tone of a darkened photo. */
const IMAGE_TONE = "#2b2622";
/** A quoted CSS url(). Quotes, backslashes and every control character (any line break ends a CSS string early,
 *  and what follows would be read as new rules) are removed. validateLib already accepts only data: images. */
export const cssUrl = (u: string) => `url("${String(u).replace(/["\\\u0000-\u001f\u007f]/g, "")}")`;
/** One rule per book/folder, so big image data-URLs live in a single <style> instead of on every page. */
export function bgStyles(lib: Library, custom: Palette[] = []): string {
  let css = "";
  // background-color: the gradient's average tone. The feed shows it behind a page the browser hasn't painted yet.
  lib.books.forEach((b) => {
    if (b.bgImage && SAFE_BG_IMAGE.test(b.bgImage)) { css += `.bgb-${cls(b.id)}{background-image:${cssUrl(b.bgImage)};background-color:${IMAGE_TONE}}\n`; return; }
    const g = bookGradient(lib, b, custom);
    css += `.bgb-${cls(b.id)}{background-image:${g.css};background-color:color-mix(in srgb, ${g.c1}, ${g.c2})}\n`;
  });
  // folders only have a swatch in lists
  lib.folders.forEach((f) => { css += `.bgf-${cls(f.id)}{background-image:${folderGradient(f, custom).css}}\n`; });
  return css;
}
