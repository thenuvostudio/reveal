"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { folderById } from "@/lib/library";
import { colorGradient, gradOf } from "@/lib/colors";
import { BUILTIN_PALETTES, findPalette, normalizeHex } from "@/lib/palettes";
import { openDialog } from "./dialogs";
import { toast } from "./toast";

/** Ready-made choices: every colour of the built-in sets, in their order. */
const PRESETS = [...new Set(BUILTIN_PALETTES.flatMap((p) => p.colors.map((c) => normalizeHex(c)!)))];
const START = "#a65f45"; // what the colour picker shows before anything is chosen (terracotta)

function FolderColorBody({ id, close }: { id: string; close: () => void }) {
  const st = useApp.getState();
  const f = folderById(st.lib, id)!;
  const [text, setText] = useState(f.color ?? ""); // empty: the folder keeps its automatic colour
  const hex = normalizeHex(text);
  const pickRef = useRef<HTMLInputElement>(null);
  useEffect(() => { pickRef.current?.focus(); }, []);
  const palette = findPalette(st.settings.theme, st.settings.customPalettes);

  const apply = (color: string | undefined) => {
    const cur = folderById(useApp.getState().lib, id);
    close();
    if (!cur) return;
    if (color) cur.color = color; else delete cur.color;
    useApp.getState().commit();
    toast(color ? `Colour set for “${cur.name}”` : `“${cur.name}” is back to an automatic colour`);
  };
  const save = () => {
    if (!text.trim()) { if (f.color) apply(undefined); else close(); return; }
    if (!hex) { toast(`“${text}” is not a colour. Use a hex code like #A65F45.`); return; }
    apply(hex);
  };

  return (
    <>
      <h3>Folder colour</h3>
      <p>The colour of <b>{f.name}</b>&apos;s swatch in the Library, the filter and the ruler. Pale colours are deepened a little, like theme colours.</p>
      <div className="fcprev">
        <span className="bgsw" data-testid="folder-color-preview" style={{ backgroundImage: (hex ? colorGradient(hex) : gradOf("f", f, palette)).css }} />
        <span className="fcnow" data-testid="folder-color-state">{hex ? (hex === f.color ? "Current colour" : "New colour") : "Automatic colour"}</span>
      </div>
      <div className="fcgrid" role="group" aria-label="Suggested colours">
        {PRESETS.map((c) => (
          <button key={c} type="button" className={`fcsw ${hex === c ? "on" : ""}`} data-fc={c} aria-label={c} aria-pressed={hex === c} title={c}
            style={{ background: c }} onClick={() => setText(c)} />
        ))}
      </div>
      <div className="palrow">
        <input type="color" ref={pickRef} data-fc-pick aria-label="Pick any colour" value={hex || START} onChange={(e) => setText(e.target.value)} />
        <input type="text" data-fc-hex aria-label="Hex code" value={text} placeholder="Automatic" spellCheck={false} maxLength={7} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      </div>
      <div className="foot">
        {f.color && <button className="btn ghost fcauto" data-fc-auto onClick={() => apply(undefined)}>Use automatic</button>}
        <button className="btn" data-x onClick={close}>Cancel</button>
        <button className="btn primary" data-ok onClick={save}>Save</button>
      </div>
    </>
  );
}

export function openFolderColorDialog(id: string) {
  if (!folderById(useApp.getState().lib, id)) return;
  openDialog((close) => <FolderColorBody id={id} close={close} />);
}
