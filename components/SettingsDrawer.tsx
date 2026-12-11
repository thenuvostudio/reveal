"use client";
import { useRef } from "react";
import { useApp } from "@/store/app";
import { useFeedPos } from "@/store/feedPos";
import { bookById } from "@/lib/library";
import { cls, rerollSeed } from "@/lib/colors";
import { BUILTIN_PALETTES, ORIGINAL_ID, drawerVars, findPalette } from "@/lib/palettes";
import { CURSORS } from "@/lib/cursors";
import type { Book, Settings } from "@/lib/types";
import { bus } from "./bus";
import { toast } from "./toast";
import { deletePaletteFlow, openPaletteDialog } from "./PaletteDialog";
import { useDrawerFocus } from "./useDrawerFocus";

/** On phones the full-screen Settings drawer is tinted with the "Stone" set (see the phone block in globals.css). */
const PHONE_COLORS = drawerVars("stone");

function Seg<T extends string | number>({ id, value, options, onPick }: { id: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="seg" id={id} role="radiogroup">
      {options.map(([v, l]) => <button key={String(v)} data-v={v} role="radio" aria-checked={v === value} className={v === value ? "on" : ""} onClick={() => onPick(v)}>{l}</button>)}
    </div>
  );
}

export default function SettingsDrawer() {
  const open = useApp((s) => s.drawer === "settings");
  const asideRef = useRef<HTMLElement>(null);
  useDrawerFocus(open, asideRef, "#setBtn");
  const settings = useApp((s) => s.settings);
  const lib = useApp((s) => s.lib);
  useApp((s) => s.version); // re-render after library edits (new colour, image)
  const bookId = useFeedPos((s) => s.bookId);
  const set = (p: Partial<Settings>) => useApp.getState().setSettings(p);
  const b = bookById(lib, bookId);

  const bgRow = (ent: Book, who: React.ReactNode) => {
    const kind = "b";
    const c = "bgb-" + cls(ent.id);
    const reroll = () => { ent.bgSeed = rerollSeed(kind, ent, findPalette(settings.theme, settings.customPalettes)); useApp.getState().commit(); };
    const remove = () => { delete ent.bgImage; useApp.getState().commit(); toast("Image removed"); };
    return (
      <div className="bgrow" data-kind={kind}>
        <div className="who">{who}</div>
        <div className={`bgsw ${c}`} />
        <button className="dbtn" data-bg="reroll" data-kind={kind} onClick={reroll}>🎲 New colour</button>
        <button className="dbtn" data-bg="upload" data-kind={kind} onClick={() => bus.pickImage?.(ent.id)}>🖼 {ent.bgImage ? "Change image" : "Upload image"}</button>
        {ent.bgImage && <button className="dbtn" data-bg="remove" data-kind={kind} onClick={remove}>✕ Remove image</button>}
      </div>
    );
  };

  return (
    <aside className={`drawer right ${open ? "open" : ""}`} id="settings" ref={asideRef} inert={!open} style={PHONE_COLORS} aria-label="Settings" aria-hidden={!open} data-testid="settings">
      <div className="dh"><h2>Settings</h2><button className="x" data-close aria-label="Close settings" onClick={() => useApp.getState().setDrawer(null)}>×</button></div>
      {open && (
        <div className="db" id="setBody">
          <div className="field">
            <div className="lbl">Quotes per scroll <span>{settings.perScroll === 1 ? "1 quote fills the screen" : settings.perScroll + " quotes stacked"}</span></div>
            <Seg id="segN" value={settings.perScroll} options={[[1, "1"], [2, "2"], [3, "3"], [4, "4"]]} onPick={(v) => set({ perScroll: v as Settings["perScroll"] })} />
          </div>
          <div className="field">
            <div className="lbl">
              <span className="lblt">Quote font size
                <button type="button" className="info" aria-label="About quote font size" aria-describedby="fsTip">i<span className="tip" role="tooltip" id="fsTip">This is the largest size. A long quote shrinks just enough to fit its space, so nothing gets cut off.</span></button>
              </span>
              <span id="fsLbl">{settings.fontSize}px</span>
            </div>
            <input type="range" id="fs" min={28} max={120} step={2} value={settings.fontSize} aria-label="Quote font size" onChange={(e) => set({ fontSize: +e.target.value })} />
          </div>
          <div className="field">
            <div className="lbl">Quote position</div>
            <Seg id="segP" value={settings.position} options={[["random", "Random"], ["left", "Left"], ["center", "Middle"], ["right", "Right"]]} onPick={(v) => set({ position: v })} />
          </div>
          <div className="field">
            <div className="lbl">Background</div>
            {b ? bgRow(b, <>Book · <b>{b.title}</b></>) : <div className="help">Import a book to set backgrounds.</div>}
          </div>
          <details className="subsec" id="lookSec" data-testid="look-section">
            <summary>Colour theme &amp; cursor</summary>
            <div className="field">
              <div className="lbl">Colour theme <span>{settings.theme === ORIGINAL_ID ? "a random gradient for every book" : "each book gets one colour of the set"}</span></div>
              <div className="themegrid" id="themes">
                <div className="themecard">
                  <button className={`themeopt ${settings.theme === ORIGINAL_ID ? "on" : ""}`} data-theme={ORIGINAL_ID} aria-pressed={settings.theme === ORIGINAL_ID} onClick={() => set({ theme: ORIGINAL_ID })}>
                    <span className="strip"><i style={{ background: "linear-gradient(90deg,#b0406f,#7a4bb0,#2f6f9f,#1f7a6a,#a8632e)" }} /></span><span className="tn">Original</span>
                  </button>
                </div>
                {[...BUILTIN_PALETTES.map((p) => ({ p, custom: false })), ...settings.customPalettes.map((p) => ({ p, custom: true }))].map(({ p, custom }) => (
                  <div className="themecard" key={p.id}>
                    <button className={`themeopt ${settings.theme === p.id ? "on" : ""}`} data-theme={p.id} aria-pressed={settings.theme === p.id} title={p.colors.join("  ")} onClick={() => set({ theme: p.id })}>
                      <span className="strip">{p.colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span><span className="tn">{p.name}</span>
                    </button>
                    {custom && (
                      <span className="themeacts">
                        <button data-theme-edit={p.id} title="Edit this set" aria-label={`Edit ${p.name}`} onClick={() => openPaletteDialog(p)}>✎</button>
                        <button data-theme-del={p.id} title="Delete this set" aria-label={`Delete ${p.name}`} onClick={() => deletePaletteFlow(p)}>✕</button>
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <button className="dbtn" data-theme-new style={{ marginTop: 8 }} onClick={() => openPaletteDialog()}>＋ New colour set</button>
            </div>
            <div className="field">
              <div className="lbl">Cursor</div>
              <div className="curgrid">
                {CURSORS.map((c) => (
                  <button key={c.id} className={`curopt ${settings.cursor === c.id ? "on" : ""}`} data-cur={c.id} title={c.name} onClick={() => set({ cursor: c.id })}>
                    <img src={c.c32} alt="" /><span>{c.name}</span>
                  </button>
                ))}
                <button className={`curopt ${settings.cursor === "system" ? "on" : ""}`} data-cur="system" onClick={() => set({ cursor: "system" })}><span className="sys">↖</span><span>System arrow</span></button>
              </div>
            </div>
          </details>
        </div>
      )}
    </aside>
  );
}
