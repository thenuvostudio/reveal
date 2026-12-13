"use client";
import { useRef } from "react";
import { useApp } from "@/store/app";
import { drawerVars } from "@/lib/palettes";
import { CURSORS } from "@/lib/cursors";
import type { Settings } from "@/lib/types";
import { useDrawerFocus } from "./useDrawerFocus";
import { useLocale, useT, type Locale } from "@/lib/i18n";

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
  const set = (p: Partial<Settings>) => useApp.getState().setSettings(p);
  const t = useT();
  // the language showing: the browser's until one is picked here (the stored setting is "auto" until then)
  const locale = useLocale((s) => s.locale);

  return (
    <aside className={`drawer right ${open ? "open" : ""}`} id="settings" ref={asideRef} inert={!open} style={PHONE_COLORS} aria-label={t("settings")} aria-hidden={!open} data-testid="settings">
      <div className="dh"><h2>{t("settings")}</h2><button className="x" data-close aria-label={t("closeSettings")} onClick={() => useApp.getState().setDrawer(null)}>×</button></div>
      {open && (
        <div className="db" id="setBody">
          <div className="field">
            <div className="lbl">
              <span className="lblt">{t("perScroll")}
                <button type="button" className="info" aria-label={t("perScrollAbout")} aria-describedby="psTip">i<span className="tip" role="tooltip" id="psTip">{settings.perScroll === 1 ? t("perScrollOne") : t("perScrollMany", settings.perScroll)}</span></button>
              </span>
            </div>
            <Seg id="segN" value={settings.perScroll} options={[[1, "1"], [2, "2"], [3, "3"], [4, "4"]]} onPick={(v) => set({ perScroll: v as Settings["perScroll"] })} />
          </div>
          <div className="field">
            <div className="lbl">
              <span className="lblt">{t("fontSize")}
                <button type="button" className="info" aria-label={t("fontSizeAbout")} aria-describedby="fsTip">i<span className="tip" role="tooltip" id="fsTip">{t("fontSizeTip")}</span></button>
              </span>
              <span id="fsLbl">{settings.fontSize}px</span>
            </div>
            <input type="range" id="fs" min={28} max={120} step={2} value={settings.fontSize} aria-label={t("fontSize")} onChange={(e) => set({ fontSize: +e.target.value })} />
          </div>
          <div className="field">
            <div className="lbl">{t("position")}</div>
            <Seg id="segP" value={settings.position} options={[["random", t("posRandom")], ["left", t("posLeft")], ["center", t("posCenter")], ["right", t("posRight")]]} onPick={(v) => set({ position: v })} />
          </div>
          <div className="field">
            {/* the same label in every language, so it can be found whichever one is showing */}
            <div className="lbl">Language · 語言</div>
            <Seg<Locale> id="segLang" value={locale} options={[["en", "English"], ["zh-TW", "繁體中文"]]} onPick={(v) => set({ lang: v })} />
          </div>
          <details className="subsec" id="lookSec" data-testid="look-section">
            <summary>{t("cursor")}</summary>
            <div className="field">
              <div className="curgrid">
                {CURSORS.map((c) => (
                  <button key={c.id} className={`curopt ${settings.cursor === c.id ? "on" : ""}`} data-cur={c.id} title={t("cursorName", c.id, c.name)} onClick={() => set({ cursor: c.id })}>
                    <img src={c.c32} alt="" /><span>{t("cursorName", c.id, c.name)}</span>
                  </button>
                ))}
                <button className={`curopt ${settings.cursor === "system" ? "on" : ""}`} data-cur="system" onClick={() => set({ cursor: "system" })}><span className="sys">↖</span><span>{t("systemArrow")}</span></button>
              </div>
            </div>
          </details>
        </div>
      )}
    </aside>
  );
}
