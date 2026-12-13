import { describe, expect, it } from "vitest";
import { BUILTIN_PALETTES, MAX_LUMINANCE, contrast, drawerColors, ORIGINAL_ID, allPalettes, findPalette, luminance, normalizeHex, toHex, toRgb, toned, validPalettes } from "@/lib/palettes";
import { bgStyles, bookGradient, colorGradient, colourSource, cssUrl, folderGradient, gradOf, paletteGradient, paletteIndex } from "@/lib/colors";
import { emptyLib, validateLib } from "@/lib/library";

const earth = BUILTIN_PALETTES.find((p) => p.id === "earth")!;

describe("the natural colour list", () => {
  it("has seven sets of five colours, 35 in all, all valid and all different", () => {
    expect(BUILTIN_PALETTES.map((p) => p.name)).toEqual(["Paper and cloth", "Earth", "Wood", "Stone", "Plants", "Water and sky", "Accents"]);
    expect(BUILTIN_PALETTES.every((p) => p.colors.length === 5)).toBe(true);
    const colors = BUILTIN_PALETTES.flatMap((p) => p.colors);
    expect(new Set(colors.map((c) => c.toLowerCase())).size).toBe(35); // no colour in two sets
    expect(colors.every((c) => normalizeHex(c) === c.toLowerCase())).toBe(true);
    expect(new Set(BUILTIN_PALETTES.map((p) => p.id)).size).toBe(7);
    expect(earth.colors).toEqual(["#CDB891", "#B88A3E", "#B5795A", "#A65F45", "#6B4E3A"]);
  });
  it("lists your own sets after the built-in ones, and finds a set by id", () => {
    const mine = { id: "c1", name: "Mine", colors: ["#111111", "#222222"] };
    expect(allPalettes([mine])).toEqual([...BUILTIN_PALETTES, mine]);
    expect(findPalette("earth", [])).toBe(earth);
    expect(findPalette("c1", [mine])).toBe(mine);
    expect(findPalette("gone", [mine])).toBeNull();
    expect(findPalette(undefined, [mine])).toBeNull();
  });
});

describe("hex codes", () => {
  it("accepts 3 and 6 digits, with or without #, in any case", () => {
    expect(normalizeHex("#A65F45")).toBe("#a65f45");
    expect(normalizeHex("a65f45")).toBe("#a65f45");
    expect(normalizeHex(" #abc ")).toBe("#aabbcc");
    for (const bad of ["", "#12", "#12345", "#1234567", "red", "#gggggg", null, 5, undefined]) expect(normalizeHex(bad)).toBeNull();
  });
  it("converts to and from RGB", () => {
    expect(toRgb("#ff8000")).toEqual([255, 128, 0]);
    expect(toHex([255, 128, 0])).toBe("#ff8000");
    expect(toHex([300, -4, 15.6])).toBe("#ff0010");
  });
});

describe("toning for white text", () => {
  it("deepens every pale colour until white text is readable, keeping its hue", () => {
    for (const c of BUILTIN_PALETTES.flatMap((p) => p.colors)) {
      const t = toned(c);
      expect(luminance(t), c).toBeLessThanOrEqual(MAX_LUMINANCE);
      const [r, g, b] = toRgb(c);
      expect(t[0] / t[1]).toBeCloseTo(r / g, 1); // same proportions, so the same hue
      expect(t[2] / t[1]).toBeCloseTo(b / g, 1);
      expect(toRgb(toHex(t))).toEqual(t); // exactly what ends up in the stylesheet
    }
    expect(luminance(toRgb("#EFE9DC"))).toBeGreaterThan(0.8); // cotton really is pale to begin with
    expect(1.05 / (MAX_LUMINANCE + 0.05)).toBeGreaterThanOrEqual(4.5); // contrast with white
  });
  it("leaves colours that are dark enough exactly as they are", () => {
    expect(toHex(toned("#3A3836"))).toBe("#3a3836");
    expect(toHex(toned("#5E4433"))).toBe("#5e4433");
    expect(toHex(toned("#000000"))).toBe("#000000");
  });
});

describe("automatic gradients", () => {
  it("every book and folder gets its own random gradient, always the same one", () => {
    const lib = emptyLib();
    lib.folders.push({ id: "f1", name: "F", parentId: null });
    lib.books.push({ id: "b1", title: "One", folderId: "f1" }, { id: "b2", title: "Two", folderId: null, bgImage: "data:image/jpeg;base64,AAAA" });
    const g = gradOf("b", lib.books[0]);
    expect(g.css).toContain("hsl(");
    expect(gradOf("b", lib.books[0])).toEqual(g);
    const css = bgStyles(lib);
    expect(css).toContain(`.bgb-b1{background-image:${g.css};background-color:color-mix(in srgb, ${g.c1}, ${g.c2})}`); // the colour shows behind a page not yet painted
    expect(css).toContain(`.bgf-f1{background-image:${gradOf("f", lib.folders[0]).css}}`);
    expect(css).toContain('.bgb-b2{background-image:url("data:image/jpeg;base64,AAAA");background-color:#2b2622}'); // an image wins
    expect(css).not.toContain("bg-all"); // All keeps its one background from globals.css
  });
});

describe("a folder's colour set or colour", () => {
  const mine = { id: "c1", name: "Mine", colors: ["#203040", "#c28a2b"] };
  function lib() {
    const l = emptyLib();
    l.folders.push({ id: "top", name: "Top", parentId: null, theme: "earth" }, { id: "sub", name: "Sub", parentId: "top" }, { id: "own", name: "Own", parentId: "top", color: "#3f5346" },
      { id: "other", name: "Other", parentId: null });
    l.books.push({ id: "a", title: "A", folderId: "top" }, { id: "b", title: "B", folderId: "sub" }, { id: "c", title: "C", folderId: "own" },
      { id: "d", title: "D", folderId: "other" }, { id: "e", title: "E", folderId: null }, { id: "p", title: "P", folderId: "top", bgImage: "data:image/jpeg;base64,AAAA" });
    return l;
  }
  it("each book in the folder, and in its subfolders, gets one colour of the set", () => {
    const l = lib(), tones = earth.colors.map((c) => toHex(toned(c)));
    for (const id of ["a", "b"]) {
      const b = l.books.find((x) => x.id === id)!;
      expect(colourSource(l, b)?.id).toBe("top");
      expect(bookGradient(l, b)).toEqual(paletteGradient(earth, "b" + id));
      expect(tones).toContain(bookGradient(l, b).c1);
    }
    expect(paletteIndex(earth, "ba")).not.toBe(paletteIndex(earth, "bb")); // not every book the same colour
  });
  it("the nearest folder's choice wins; a picked colour colours every book in it", () => {
    const l = lib(), c = l.books.find((x) => x.id === "c")!;
    expect(colourSource(l, c)?.id).toBe("own");
    expect(bookGradient(l, c)).toEqual(colorGradient("#3f5346"));
  });
  it("books outside, or in folders with no choice, keep their automatic gradients", () => {
    const l = lib();
    for (const id of ["d", "e"]) { const b = l.books.find((x) => x.id === id)!; expect(colourSource(l, b)).toBeUndefined(); expect(bookGradient(l, b)).toEqual(gradOf("b", b)); }
  });
  it("an uploaded picture still wins", () => {
    expect(bgStyles(lib())).toContain('.bgb-p{background-image:url("data:image/jpeg;base64,AAAA");background-color:#2b2622}');
  });
  it("your own sets work too; a set that no longer exists counts as no choice", () => {
    const l = lib();
    l.folders[0].theme = "c1";
    const a = l.books.find((x) => x.id === "a")!;
    expect(bookGradient(l, a, [mine])).toEqual(paletteGradient(mine, "ba"));
    expect(bookGradient(l, a, [])).toEqual(gradOf("b", a));
    expect(folderGradient(l.folders[0], [mine])).toEqual(paletteGradient(mine, "ftop"));
    expect(folderGradient(l.folders[0], [])).toEqual(gradOf("f", l.folders[0]));
  });
  it("the folder's own swatch shows its choice, and bgStyles writes every book's colour", () => {
    const l = lib(), css = bgStyles(l);
    expect(css).toContain(`.bgf-top{background-image:${paletteGradient(earth, "ftop").css}}`);
    expect(css).toContain(`.bgf-own{background-image:${colorGradient("#3f5346").css}}`);
    const g = paletteGradient(earth, "ba");
    expect(css).toContain(`.bgb-a{background-image:${g.css};background-color:color-mix(in srgb, ${g.c1}, ${g.c2})}`);
  });
  it("is kept when a library is read back; a colour wins if a folder somehow has both", () => {
    const v = validateLib({ books: [], highlights: [], folders: [{ id: "f", name: "F", parentId: null, theme: "earth" }, { id: "g", name: "G", parentId: null, theme: "earth", color: "#123456" }, { id: "h", name: "H", parentId: null, theme: 5 }] });
    expect(v.folders.map((f) => [f.theme, f.color])).toEqual([["earth", undefined], [undefined, "#123456"], [undefined, undefined]]);
  });
});

describe("custom sets read from storage", () => {
  it("keeps good sets and repairs their colours", () => {
    expect(validPalettes([{ id: "c1", name: " Mine ", colors: ["#ABC", "112233", "nope"] }])).toEqual([{ id: "c1", name: "Mine", colors: ["#aabbcc", "#112233"] }]);
  });
  it("drops anything unusable", () => {
    expect(validPalettes(undefined)).toEqual([]);
    expect(validPalettes("x")).toEqual([]);
    expect(validPalettes([
      null, { id: "c1" }, { id: "c2", name: "", colors: ["#111111", "#222222"] }, { id: "c3", name: "One colour", colors: ["#111111"] },
      { id: "earth", name: "Clash with a built-in", colors: ["#111111", "#222222"] }, { id: ORIGINAL_ID, name: "Clash", colors: ["#111111", "#222222"] },
      { id: "ok", name: "Ok", colors: ["#111111", "#222222"] }, { id: "ok", name: "Same id again", colors: ["#111111", "#222222"] },
    ])).toEqual([{ id: "ok", name: "Ok", colors: ["#111111", "#222222"] }]);
  });
  it("never keeps more than six colours", () => {
    const many = Array.from({ length: 9 }, (_, i) => `#${i}${i}${i}${i}${i}${i}`);
    expect(validPalettes([{ id: "c1", name: "Many", colors: many }])[0].colors).toHaveLength(6);
  });
});

describe("drawer colours on phones", () => {
  it("are tinted from the set, and every text colour reads at 4.5:1 on every surface", () => {
    for (const id of ["plants", "stone"]) {
      const c = drawerColors(id);
      const surfaces = [c.card, c.paper, c.paperEnd, c.paper2, c.accentSoft].map(toRgb);
      for (const fg of [c.ink, c.ink2, c.ink3, c.accent]) for (const bg of surfaces) expect(contrast(toRgb(fg), bg), `${id} ${fg}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(drawerColors("plants").ink2).toBe("#3f5346"); // pine, already dark enough, is used as it is
    expect(() => drawerColors("nope")).toThrow();
  });
});

describe("background CSS", () => {
  it("cssUrl removes every character that could end the CSS string early", () => {
    for (const ch of ['"', "\\", "\n", "\r", "\f", "\t", "\u0000", "\u007f"]) expect(cssUrl(`a${ch}b`)).toBe('url("ab")');
  });
  it("a folder with a picked colour gets a gradient of that colour; the others stay automatic", () => {
    const lib = emptyLib();
    lib.folders.push({ id: "f", name: "F", parentId: null, color: "#3f5346" }, { id: "g", name: "G", parentId: null });
    const css = bgStyles(lib);
    expect(css).toContain(".bgf-f{background-image:" + colorGradient("#3f5346").css + "}");
    expect(css).toContain(".bgf-g{background-image:" + gradOf("f", lib.folders[1]).css + "}");
    expect(luminance(toRgb(colorGradient("#f5f0e6").c1))).toBeLessThanOrEqual(MAX_LUMINANCE); // pale picks are deepened
  });
  it("bgStyles writes no rule for a picture that isn't an inlined image", () => {
    const lib = emptyLib();
    lib.books.push({ id: "b", title: "B", folderId: null, bgImage: "x\r);}body{background:red}" });
    const css = bgStyles(lib);
    expect(css).not.toContain("body{");
    expect(css).not.toContain("url(");
  });
});
