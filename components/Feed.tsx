"use client";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { useFeedPos } from "@/store/feedPos";
import { buildPages, modeHighlights, positionOf, slotWeight, type Room } from "@/lib/feed";
import { bookById, folderById, hlById } from "@/lib/library";
import { cls } from "@/lib/colors";
import { hilite, terms, looksTruncated, READMOO_CUT_AT } from "@/lib/text";
import { t, useT } from "@/lib/i18n";
import { hiliteHTML } from "@/lib/richtext";
import type { Highlight, Page } from "@/lib/types";
import { bus } from "./bus";
import { QuoteActions } from "./QuoteActions";
import { openDialog } from "./dialogs";

/** The smallest quote size. A quote that doesn't fit even at this size is clipped with a fade and "Read all". */
export const MIN_FONT = 14;
/** Room the "Read all" button takes under a clipped quote (keep in step with .readall in globals.css). */
const READ_ALL_H = 38;

interface Fit { s: HTMLElement; q: HTMLElement; avail: number; lo: number; hi: number; g: number; ok: boolean; done: boolean }
/** One measurement of a quote at size `g`: narrow the range, then guess the next size from the text's area
 *  (it grows with the square of the size), so most quotes settle in two or three tries. */
function narrow(f: Fit, h: number) {
  if (h <= f.avail) { f.lo = f.g; f.ok = true; } else f.hi = f.g;
  if (!f.ok && f.g <= MIN_FONT) { f.done = true; return; } // doesn't fit even at the smallest size
  if (f.ok && f.hi - f.lo <= 1) { f.done = true; return; }
  let n = f.g * Math.sqrt(Math.max(1, f.avail) / Math.max(1, h));
  n = f.ok ? Math.min(f.hi - 0.25, Math.max(f.lo + 0.25, n)) : Math.max(MIN_FONT, Math.min(f.hi - 0.25, n * 0.97));
  if (Math.abs(n - f.g) < 0.3) n = f.ok ? (f.lo + f.hi) / 2 : Math.max(MIN_FONT, f.g - 1);
  f.g = n;
}
/** Fits every quote on a page: the largest size up to `max` at which it fits its slot. All the page's quotes are
 *  measured together, one layout per pass, instead of a long search quote by quote. */
function fitPage(page: HTMLElement, max: number) {
  const fs: Fit[] = [];
  page.querySelectorAll<HTMLElement>(".slot[data-id]").forEach((s) => {
    const q = s.querySelector<HTMLElement>(".quote");
    if (!q) return;
    delete s.dataset.clip; q.style.maxHeight = ""; q.style.fontSize = max + "px";
    fs.push({ s, q, avail: 0, lo: MIN_FONT, hi: max, g: max, ok: false, done: false });
  });
  if (!fs.length) return;
  const cs = getComputedStyle(fs[0].s), pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  fs.forEach((f) => {
    const attr = f.s.querySelector<HTMLElement>(".attr");
    const attrH = attr ? attr.offsetHeight + parseFloat(getComputedStyle(attr).marginTop) : 0;
    f.avail = f.s.clientHeight - pad - attrH - 2;
    narrow(f, f.q.offsetHeight);
  });
  for (let pass = 0; pass < 6; pass++) {
    const open = fs.filter((f) => !f.done);
    if (!open.length) break;
    open.forEach((f) => { f.q.style.fontSize = f.g + "px"; }); // all writes, then all reads: one layout per pass
    open.forEach((f) => narrow(f, f.q.offsetHeight));
  }
  fs.forEach((f) => {
    if (f.ok) { f.q.style.fontSize = Math.floor(f.lo) + "px"; return; }
    f.q.style.fontSize = MIN_FONT + "px";
    f.q.style.maxHeight = Math.max(MIN_FONT * 2, f.avail - READ_ALL_H) + "px";
    f.s.dataset.clip = "";
  });
}

/** The whole of a quote too long for its space, in a dialog. */
function openReader(h: Highlight, title: string) {
  openDialog((close) => (
    <div className="reader" data-testid="reader">
      <h3>{title}</h3>
      <p className="rmeta">{[h.chapter && t("chapter", h.chapter), h.date].filter(Boolean).join(" · ")}</p>
      <div className="rtext" lang="zh-Hant" dangerouslySetInnerHTML={{ __html: h.html ? hiliteHTML(h.html, []) : hilite(h.text, []) }} />
      <div className="foot"><button className="btn primary" data-ok onClick={close}>{t("close")}</button></div>
    </div>
  ), { wide: true });
}

/** The room for quotes on a page of this window, from the page layout in globals.css. Used to give a quote too
 *  long to share a page one of its own. `readable`: the smallest size still easy to read (just above MIN_FONT). */
function roomFor(w: number, h: number, perScroll: number): Room {
  const phone = w <= 760, barH = 64;
  const padTop = phone ? 80 : 88, padBottom = barH + (phone ? 30 : 36);
  const dense = perScroll >= 3; // .page.dense: tighter spacing, so the room goes to the quotes
  const gap = phone ? (dense ? 0.02 : 0.03) * h : dense ? Math.min(0.03 * h, 28) : Math.min(0.07 * h, 64);
  const perSlot = (dense ? 0.02 : 0.04) * h + (phone ? 30 : 44); // the slot's own padding, plus the book/chapter line under the quote
  const textW = phone ? w * 0.86 : Math.min(w * 0.8 * 0.72, 1050);
  return { width: textW, height: h - padTop - padBottom - gap * (perScroll - 1) - perSlot * perScroll, readable: phone ? 15 : 16 };
}

interface SlotProps { h: Highlight; title: string; folder: string; pos: string; selected: boolean; ts: string[]; contentKey: string; weight?: number }
const Slot = memo(function Slot({ h, title, folder, pos, selected, ts, weight }: SlotProps) {
  const content = h.html ? hiliteHTML(h.html, ts) : hilite(h.text, ts);
  const trunc = looksTruncated(h);
  const t = useT();
  const Dot = () => <span className="dot">·</span>;
  return (
    <div className={`slot ${pos} ${selected ? "sel" : ""}`} data-id={h.id} style={weight ? { flexGrow: weight } : undefined}>
      <div className="qwrap">
        <p className="quote" data-testid="quote" lang="zh-Hant"><span className="qm">“</span><span dangerouslySetInnerHTML={{ __html: content }} /><span className="qm">”</span></p>
        <button type="button" className="readall" data-testid="read-all" onClick={(e) => { e.stopPropagation(); openReader(h, title); }}>{t("readAll")}</button>
        <div className="attr">
          <span className="dash">——</span><span className="bk" lang="zh-Hant" title={t("bookClickHint")}>{title}</span>
          {/* on phones only the book and chapter show, on one line */}
          {folder && <span className="m m-fd"><Dot />{folder}</span>}
          {h.chapter && <span className="m m-ch"><Dot />{t("chapter", h.chapter)}</span>}
          {h.date && <span className="m m-dt"><Dot />{h.date}</span>}
          {h.html && <span className="m m-ed"><Dot />{t("edited")}</span>}
          {(h.note || h.readmooNote) && <span className="has-note" title={t("hasNote")}>✎</span>}
          {trunc && <span className="trunc" title={t("truncHelp", READMOO_CUT_AT)}>{t("truncLabel")}</span>}
        </div>
        {selected && <QuoteActions h={h} />}
      </div>
    </div>
  );
});

/** Firefox fills a not-yet-painted part of a scrolling box with the box's own background colour (see onScroll). */
const FILLS_WITH_OWN_BG = typeof document !== "undefined" && "MozAppearance" in document.documentElement.style;

/** A height change smaller than this at the same width is a phone's toolbar showing or hiding. */
const TOOLBAR_H = 150;

const onIdle = (fn: () => void): number =>
  typeof requestIdleCallback === "function" ? requestIdleCallback(fn, { timeout: 600 }) : (setTimeout(fn, 40) as unknown as number);
const cancelIdle = (id: number) => { if (typeof cancelIdleCallback === "function") cancelIdleCallback(id); else clearTimeout(id); };

export default function Feed() {
  const version = useApp((s) => s.version);
  const lib = useApp((s) => s.lib);
  const mode = useApp((s) => s.mode);
  const filter = useApp((s) => s.filter);
  const settings = useApp((s) => s.settings);
  const query = useApp((s) => s.query);
  useT(); // re-render the empty-page text when the language changes
  const feedRef = useRef<HTMLElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const cur = useRef(0);
  const lastNavSeq = useRef(-1);
  const shown = useRef<Page[]>([]); // the pages last laid out, to find where the reader was when they change
  const scrolling = useRef(false); // between the first scroll event and the scroll settling
  const touching = useRef(false); // a finger is on the feed: the scroll isn't over, however still it is
  const pendingResize = useRef(false); // the window changed size mid-gesture; applied once the scroll settles
  const dir = useRef(1); // the way the reader last scrolled: 1 down, -1 up
  // The height the pages have (--ph). Which page is on screen must be worked out from this, not the window's height:
  // the two differ while a resize waits for the scroll to settle, and deep in the feed that put the reader pages away.
  const pageH = useRef(0);
  const ph = () => pageH.current || feedRef.current?.clientHeight || 1;
  const setPageH = useCallback((h: number) => { pageH.current = h; document.documentElement.style.setProperty("--ph", h + "px"); }, []);
  const published = useRef(-1); // the page the rest of the app was last told about
  const idle = useRef(0);
  const [vp, setVp] = useState(() => ({ w: innerWidth, h: innerHeight }));
  const anim = useRef<{ to: number; raf: number } | null>(null); // a page turn in progress (keyboard)
  const lastTop = useRef(0);
  const tinted = useRef<Element | null>(null);
  const tintRef = useRef<HTMLDivElement>(null);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => modeHighlights({ lib, mode, filter, settings, query }), [version, mode, filter, settings.withinBook, query]);
  const room = useMemo(() => roomFor(vp.w, vp.h, settings.perScroll), [vp, settings.perScroll]);
  const pages = useMemo(() => buildPages(list, settings.perScroll, room), [list, settings.perScroll, room]);
  const ts = useMemo(() => (mode.type === "search" ? terms(query) : []), [mode.type, query]);

  const fitKey = useCallback(() => {
    const el = feedRef.current!;
    const st = useApp.getState();
    return `${st.settings.fontSize}|${st.settings.perScroll}|${st.settings.position}|${el.clientWidth}|${el.clientHeight}|${st.version}`;
  }, []);
  /** Fits page `i` now, unless it already is. Returns whether it did any work. */
  const fitAt = useCallback((i: number) => {
    const p = feedRef.current?.children[i] as HTMLElement | undefined;
    if (!p || !p.classList.contains("page")) return false;
    const k = fitKey();
    if (p.dataset.fit === k) return false;
    p.dataset.fit = k;
    fitPage(p, useApp.getState().settings.fontSize);
    return true;
  }, [fitKey]);
  /** Fits the pages around the reader ahead of time, one page per idle moment, and never while scrolling:
   *  measuring text is the slowest thing the feed does, and doing it mid-scroll made phones stall. */
  const fitAhead = useCallback(() => {
    cancelIdle(idle.current);
    const run = () => {
      if (scrolling.current) return; // picked up again when the scroll settles
      const i = cur.current, d = dir.current; // the way the reader is heading first
      for (const k of [i, i + d, i - d, i + 2 * d, i - 2 * d, i + 3 * d, i + 4 * d]) if (fitAt(k)) { idle.current = onIdle(run); return; }
    };
    idle.current = onIdle(run);
  }, [fitAt]);
  /** Tells the rest of the app (progress label, ruler, Settings) which page the reader is on. */
  const publish = useCallback((force = false) => {
    const el = feedRef.current; if (!el) return;
    const i = cur.current;
    if (i === published.current && !force) return;
    published.current = i;
    const pageEl = el.children[i] as HTMLElement | undefined;
    const ids = pageEl ? [...pageEl.querySelectorAll<HTMLElement>(".slot[data-id]")].map((s) => s.dataset.id!) : [];
    setSel((s) => (s && ids.includes(s) ? s : null)); // a quote picked on the new page stays picked
    const first = ids[0] ? hlById(useApp.getState().lib, ids[0]) : undefined;
    useFeedPos.setState({ page: i, bookId: first?.bookId ?? null, firstId: first?.id ?? null, pageIds: ids });
  }, []);
  /** Applies a change of window size: the page height, the scroll position, and (unless only the phone's toolbar
   *  came or went) the page layout. Never mid-gesture: moving the scroll or rebuilding pages under a finger made the
   *  feed jump and flash, so a resize then waits for the scroll to settle. */
  const applyResize = useCallback(() => {
    const el = feedRef.current; if (!el) return;
    if (touching.current || scrolling.current) { pendingResize.current = true; return; }
    pendingResize.current = false;
    const keep = cur.current; // worked out from the old page height, which the pages still have
    setPageH(el.clientHeight);
    if (Math.abs(el.scrollTop - keep * el.clientHeight) >= 1) el.scrollTop = keep * el.clientHeight;
    fitAt(keep); fitAhead();
    const w = innerWidth, h = innerHeight;
    // a phone's toolbar showing or hiding changes the height a little: not worth re-packing every page for
    setVp((v) => (v.w === w && Math.abs(v.h - h) < TOOLBAR_H ? v : { w, h }));
  }, [fitAt, fitAhead, setPageH]);
  /** The scroll has come to rest: catch up on a resize, fit the page on screen, update the app, then fit the pages
   *  either side and further on when idle (the neighbours first, so turning either way shows a fitted page). */
  const settle = useCallback(() => {
    if (touching.current) return; // still held: lifting the finger settles it
    scrolling.current = false;
    if (pendingResize.current) applyResize();
    fitAt(cur.current);
    publish();
    fitAhead();
  }, [fitAt, publish, fitAhead, applyResize]);

  const onScroll = useCallback(() => {
    const el = feedRef.current; if (!el) return;
    const ph = pageH.current || el.clientHeight || 1;
    const n = el.querySelectorAll(".page[data-pi]").length;
    const i = Math.max(0, Math.min(n - 1, Math.round(el.scrollTop / ph)));
    // Tint the layer behind the feed with the colour of the page coming into view, so if a fast scroll outruns the
    // browser's painting, the gap shows a matching colour instead of a dark bar. Chrome shows that layer through the
    // gap; not the feed's own background there, since changing it made Chrome redraw every page (twice the work of a
    // fast scroll). Firefox fills the gap with the feed's own background and ignores what is behind, so it gets both.
    const down = el.scrollTop >= lastTop.current;
    if (el.scrollTop !== lastTop.current) dir.current = down ? 1 : -1;
    lastTop.current = el.scrollTop;
    const ahead = el.children[Math.max(0, Math.floor(el.scrollTop / ph) + (down ? 1 : 0))] ?? el.children[i];
    if (ahead && ahead !== tinted.current) {
      tinted.current = ahead;
      const c = getComputedStyle(ahead).backgroundColor;
      if (c && c !== "rgba(0, 0, 0, 0)") {
        if (tintRef.current) tintRef.current.style.backgroundColor = c;
        if (FILLS_WITH_OWN_BG) el.style.backgroundColor = c;
      }
    }
    cur.current = i; // the app hears about it once the scroll settles
  }, []);

  // scrolling: light work each frame, the rest once the scroll has settled: no finger on the screen and no
  // scroll event for a moment (not scrollend: a wheel fling fires it between ticks, mid-scroll)
  useEffect(() => {
    const el = feedRef.current!;
    let queued = 0, quiet: ReturnType<typeof setTimeout> | undefined;
    const arm = () => { clearTimeout(quiet); if (!touching.current) quiet = setTimeout(settle, 140); };
    const onS = () => {
      scrolling.current = true;
      cancelIdle(idle.current);
      if (!queued) queued = requestAnimationFrame(() => { queued = 0; onScroll(); });
      arm();
    };
    const down = () => { touching.current = true; clearTimeout(quiet); cancelIdle(idle.current); };
    const up = (e: TouchEvent) => { if (e.touches.length) return; touching.current = false; arm(); }; // momentum may follow
    el.addEventListener("scroll", onS, { passive: true });
    el.addEventListener("touchstart", down, { passive: true });
    el.addEventListener("touchend", up, { passive: true });
    el.addEventListener("touchcancel", up, { passive: true });
    return () => {
      el.removeEventListener("scroll", onS);
      el.removeEventListener("touchstart", down); el.removeEventListener("touchend", up); el.removeEventListener("touchcancel", up);
      cancelAnimationFrame(queued); clearTimeout(quiet); cancelIdle(idle.current);
    };
  }, [onScroll, settle]);

  // after the pages change: place the reader (top / keep / a given highlight), then fit and observe
  useLayoutEffect(() => {
    const el = feedRef.current; if (!el) return;
    const busy = touching.current || scrolling.current;
    if (busy) pendingResize.current = true; // the page height catches up once the scroll settles
    else setPageH(el.clientHeight);
    const { nav, navSeq } = useApp.getState();
    const fresh = navSeq !== lastNavSeq.current;
    lastNavSeq.current = navSeq;
    const find = (id: string | null | undefined) => (id ? pages.findIndex((p) => p.items.some((h) => h.id === id)) : -1);
    const old = cur.current;
    let target: number;
    if (fresh && nav.kind === "top") target = 0;
    else if (fresh && nav.kind === "keepId") { const i = find(nav.id); target = i >= 0 ? i : Math.min(old, pages.length - 1); }
    else {
      // the published position lags while scrolling, so go by the page actually on screen
      const was = shown.current[old]?.items.map((h) => h.id) ?? [useFeedPos.getState().firstId];
      const i = was.map(find).find((j) => j >= 0) ?? -1;
      target = i >= 0 ? i : Math.min(old, pages.length - 1);
    }
    shown.current = pages;
    target = Math.max(0, target);
    if (target !== old) setSel(null);
    cur.current = target;
    // mid-gesture, a reader still on the same page is left where the finger has them
    const h = ph();
    if (!(busy && target === old) && Math.abs(el.scrollTop - target * h) >= 1) el.scrollTop = target * h;
    onScroll();
    fitAt(target); // the page on screen is fitted before it is drawn; the rest follow when idle
    publish(true); // refresh the reader's position even if the page index is unchanged
    fitAhead();
  }, [pages, fitAt, onScroll, publish, fitAhead, setPageH]);

  // settings that change sizes but not the pages: refit what's on screen
  useLayoutEffect(() => { if (feedRef.current) { fitAt(cur.current); fitAhead(); } }, [settings.fontSize, settings.position, fitAt, fitAhead]);

  // window size changes
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const onR = () => { clearTimeout(t); t = setTimeout(applyResize, 80); };
    addEventListener("resize", onR);
    return () => { removeEventListener("resize", onR); clearTimeout(t); };
  }, [applyResize]);

  // while Ctrl/⌘ is held, book names show they can be clicked
  useEffect(() => {
    const root = document.documentElement;
    const sync = (e: KeyboardEvent | MouseEvent) => root.classList.toggle("modkey", e.ctrlKey || e.metaKey);
    const off = () => root.classList.remove("modkey");
    addEventListener("keydown", sync); addEventListener("keyup", sync); addEventListener("mousemove", sync); addEventListener("blur", off);
    return () => { removeEventListener("keydown", sync); removeEventListener("keyup", sync); removeEventListener("mousemove", sync); removeEventListener("blur", off); off(); };
  }, []);

  // handles for keyboard shortcuts. A page turn is our own eased glide rather than the browser's quick
  // "smooth" scroll: snapping is paused while it runs, and a wheel, touch or click takes over at once.
  useEffect(() => {
    const el = feedRef.current!;
    const stop = () => {
      const a = anim.current; if (!a) return;
      cancelAnimationFrame(a.raf); anim.current = null; el.style.scrollSnapType = "";
    };
    bus.goPage = (d) => {
      const n = el.querySelectorAll(".page[data-pi]").length; if (!n) return;
      const from = anim.current ? anim.current.to : cur.current; // pressing again mid-turn goes one page further
      const i = d === "first" ? 0 : d === "last" ? n - 1 : Math.max(0, Math.min(n - 1, from + d));
      const end = i * ph();
      stop();
      const start = el.scrollTop, dist = end - start;
      if (Math.abs(dist) < 1) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.scrollTop = end; return; }
      const pagesAway = Math.abs(dist) / ph();
      const dur = Math.min(1200, 800 + 140 * Math.log2(1 + Math.max(0, pagesAway - 1)));
      const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // ease in-out
      const t0 = performance.now();
      el.style.scrollSnapType = "none";
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / dur);
        el.scrollTop = t < 1 ? start + dist * ease(t) : end;
        if (t < 1) anim.current = { to: i, raf: requestAnimationFrame(step) };
        else { anim.current = null; el.style.scrollSnapType = ""; }
      };
      anim.current = { to: i, raf: requestAnimationFrame(step) };
    };
    bus.deselect = () => setSel(null);
    const takeOver = ["wheel", "touchstart", "pointerdown"] as const;
    takeOver.forEach((t) => el.addEventListener(t, stop, { passive: true }));
    return () => { stop(); takeOver.forEach((t) => el.removeEventListener(t, stop)); bus.goPage = undefined; bus.deselect = undefined; };
  }, []);

  const onClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest(".qa")) return;
    const slot = t.closest<HTMLElement>(".slot[data-id]");
    // Ctrl+click (⌘+click on a Mac) on the book's name: show that book's highlights, starting at this one
    if ((e.ctrlKey || e.metaKey) && slot && t.closest(".attr .bk")) {
      const h = hlById(useApp.getState().lib, slot.dataset.id!);
      if (h) { e.preventDefault(); setSel(null); useApp.getState().setMode({ type: "book", id: h.bookId, at: h.id }); }
      return;
    }
    const hit = slot && t.closest(".qwrap");
    if (hit) setSel((s) => (s === slot!.dataset.id ? null : slot!.dataset.id!));
    else setSel(null);
  };

  const emptyMsg = mode.type === "search"
    ? <>{t("noMatch", query)}<small>{t("noMatchHint")}</small></>
    : <>{t("nothingHere")}<small>{mode.type === "tag" ? t("noTagged") : t("noHighlightsHere")}</small></>;

  return (
    <>
    <div id="feedTint" ref={tintRef} data-testid="feed-tint" aria-hidden="true" />
    <main id="feed" ref={feedRef} tabIndex={-1} aria-label={t("highlights")} onClick={onClick}>
      {pages.length ? pages.map((p, pi) => {
        const b = bookById(lib, p.bookId);
        // a shared page splits its height by quote length; a quote too long to share has the page to itself
        const share = settings.perScroll > 1 && !p.solo;
        const weights = share ? p.items.map(slotWeight) : [];
        const avg = weights.length ? weights.reduce((a, w) => a + w, 0) / weights.length : 1;
        // All runs through every book, so it keeps one background (from the colour theme) instead of changing with each book
        const bg = mode.type === "all" ? "bg-all" : `bgb-${cls(p.bookId)} ${b?.bgImage ? "img" : ""}`;
        return (
          <section key={p.items.map((h) => h.id).join("|")} className={`page ${bg} ${p.solo ? "solo" : ""} ${settings.perScroll >= 3 && !p.solo ? "dense" : ""}`} data-pi={pi}>
            {p.items.map((h, k) => {
              const hb = bookById(lib, h.bookId);
              const f = hb ? folderById(lib, hb.folderId) : undefined;
              return <Slot key={h.id} h={h} title={hb?.title ?? ""} folder={f?.name ?? ""} pos={positionOf(h, settings.position)} selected={sel === h.id} ts={ts}
                contentKey={`${version}`} weight={share ? weights[k] : undefined} />;
            })}
            {!p.solo && Array.from({ length: Math.max(0, settings.perScroll - p.items.length) }, (_, i) => <div key={"e" + i} className="slot" style={share ? { flexGrow: avg } : undefined} />)}
          </section>
        );
      }) : <section className="page bg-default"><div className="empty-msg">{emptyMsg}</div></section>}
    </main>
    </>
  );
}
