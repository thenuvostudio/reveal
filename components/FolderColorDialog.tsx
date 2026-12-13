"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { folderById } from "@/lib/library";
import { colorGradient, gradOf } from "@/lib/colors";
import { BUILTIN_PALETTES, normalizeHex, type Palette } from "@/lib/palettes";
import { openDialog } from "./dialogs";
import { deletePaletteFlow, openPaletteDialog } from "./PaletteDialog";
import { toast } from "./toast";
import { t, useT } from "@/lib/i18n";

const START = "#a65f45"; // what the colour picker shows before anything is chosen (terracotta)

function FolderColorBody({ id, close }: { id: string; close: () => void }) {
  const st = useApp.getState();
  const f = folderById(st.lib, id)!;
  const [text, setText] = useState(f.color ?? ""); // empty: the folder keeps its automatic colour
  const hex = normalizeHex(text);
  const pickRef = useRef<HTMLInputElement>(null);
  useEffect(() => { pickRef.current?.focus(); }, []);
  const custom = useApp((s) => s.settings.customPalettes); // re-render when a set is added, edited or deleted from here
  useT();
  const sets: { p: Palette; mine: boolean }[] = [...BUILTIN_PALETTES.map((p) => ({ p, mine: false })), ...custom.map((p) => ({ p, mine: true }))];

  const apply = (color: string | undefined) => {
    const cur = folderById(useApp.getState().lib, id);
    close();
    if (!cur) return;
    if (color) cur.color = color; else delete cur.color;
    useApp.getState().commit();
    toast(color ? t("folderColourSet", cur.name) : t("folderColourAuto", cur.name));
  };
  const save = () => {
    if (!text.trim()) { if (f.color) apply(undefined); else close(); return; }
    if (!hex) { toast(t("notAColour", text)); return; }
    apply(hex);
  };

  return (
    <>
      <h3>{t("folderColour")}</h3>
      <p>{t("folderColourIntro", f.name)}</p>
      <div className="fcprev">
        <span className="bgsw" data-testid="folder-color-preview" style={{ backgroundImage: (hex ? colorGradient(hex) : gradOf("f", f)).css }} />
        <span className="fcnow" data-testid="folder-color-state">{hex ? (hex === f.color ? t("colourCurrent") : t("colourNew")) : t("colourAuto")}</span>
      </div>
      {/* one row per colour set: its name and its colours; a click picks that colour for this folder */}
      <div className="fcsets" role="group" aria-label={t("colourSets")}>
        {sets.map(({ p, mine }) => {
          const name = mine ? p.name : t("paletteName", p.id, p.name);
          return (
            <div className="fcset" key={p.id} data-set={p.id} role="group" aria-label={name}>
              <span className="fcn" title={name}>{name}</span>
              <span className="fcsws">
                {p.colors.map((raw, i) => {
                  const c = normalizeHex(raw)!;
                  return <button key={i} type="button" className={`fcsw ${hex === c ? "on" : ""}`} data-fc={c} aria-label={c} aria-pressed={hex === c} title={c}
                    style={{ background: c }} onClick={() => setText(c)} />;
                })}
              </span>
              {mine && (
                <span className="fcacts">
                  <button type="button" data-set-edit={p.id} title={t("editSet")} aria-label={t("editNamed", p.name)} onClick={() => openPaletteDialog(p)}>✎</button>
                  <button type="button" data-set-del={p.id} title={t("deleteSet")} aria-label={t("deleteNamed", p.name)} onClick={() => deletePaletteFlow(p)}>✕</button>
                </span>
              )}
            </div>
          );
        })}
        <button type="button" className="dbtn fcnew" data-set-new onClick={() => openPaletteDialog()}>{t("newSet")}</button>
      </div>
      <div className="palrow">
        <input type="color" ref={pickRef} data-fc-pick aria-label={t("pickAnyColour")} value={hex || START} onChange={(e) => setText(e.target.value)} />
        <input type="text" data-fc-hex aria-label={t("hexCode")} value={text} placeholder={t("automatic")} spellCheck={false} maxLength={7} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      </div>
      <div className="foot">
        {f.color && <button className="btn ghost fcauto" data-fc-auto onClick={() => apply(undefined)}>{t("useAutomatic")}</button>}
        <button className="btn" data-x onClick={close}>{t("cancel")}</button>
        <button className="btn primary" data-ok onClick={save}>{t("save")}</button>
      </div>
    </>
  );
}

export function openFolderColorDialog(id: string) {
  if (!folderById(useApp.getState().lib, id)) return;
  openDialog((close) => <FolderColorBody id={id} close={close} />);
}
