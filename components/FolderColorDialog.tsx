"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/store/app";
import { folderById } from "@/lib/library";
import { colorGradient, gradOf, paletteGradient } from "@/lib/colors";
import { BUILTIN_PALETTES, findPalette, normalizeHex, type Palette } from "@/lib/palettes";
import { openDialog } from "./dialogs";
import { deletePaletteFlow, openPaletteDialog } from "./PaletteDialog";
import { toast } from "./toast";
import { t, useT } from "@/lib/i18n";

const START = "#a65f45"; // what the colour picker shows before anything is chosen (terracotta)

function FolderColorBody({ id, close }: { id: string; close: () => void }) {
  const st = useApp.getState();
  const f = folderById(st.lib, id)!;
  const custom = useApp((s) => s.settings.customPalettes); // re-render when a set is added, edited or deleted from here
  useT();
  // what is chosen in the dialog: a colour set (theme), or a colour typed / picked (text), or neither (automatic)
  const [theme, setTheme] = useState<string | null>(findPalette(f.theme, custom) ? f.theme! : null);
  const [text, setText] = useState(f.color ?? "");
  const hex = normalizeHex(text);
  const chosenSet = findPalette(theme ?? undefined, custom);
  // a set chosen here and then deleted is no longer a choice
  useEffect(() => { if (theme && !chosenSet) setTheme(null); }, [theme, chosenSet]);
  const sets: { p: Palette; mine: boolean }[] = [...BUILTIN_PALETTES.map((p) => ({ p, mine: false })), ...custom.map((p) => ({ p, mine: true }))];
  const nameOf = (p: Palette, mine: boolean) => (mine ? p.name : t("paletteName", p.id, p.name));
  const hasChoice = !!(f.color || findPalette(f.theme, custom));

  const pickTheme = (pid: string) => { setTheme(pid); setText(""); };
  const pickColour = (v: string) => { setText(v); setTheme(null); };
  const apply = (choice: { color?: string; theme?: string }) => {
    const cur = folderById(useApp.getState().lib, id);
    close();
    if (!cur) return;
    delete cur.color; delete cur.theme;
    if (choice.color) cur.color = choice.color;
    if (choice.theme) cur.theme = choice.theme;
    useApp.getState().commit();
    const p = findPalette(choice.theme, useApp.getState().settings.customPalettes);
    toast(p ? t("folderThemeSet", cur.name, nameOf(p, !BUILTIN_PALETTES.includes(p))) : choice.color ? t("folderColourSet", cur.name) : t("folderColourAuto", cur.name));
  };
  const save = () => {
    if (chosenSet) { apply({ theme: chosenSet.id }); return; }
    if (!text.trim()) { if (hasChoice) apply({}); else close(); return; }
    if (!hex) { toast(t("notAColour", text)); return; }
    apply({ color: hex });
  };

  const preview = chosenSet ? paletteGradient(chosenSet, "f" + f.id) : hex ? colorGradient(hex) : gradOf("f", f);
  const nowChosen = chosenSet ? chosenSet.id === f.theme : hex ? hex === f.color : !hasChoice;
  const state = chosenSet ? nameOf(chosenSet, custom.includes(chosenSet)) : hex ? (nowChosen ? t("colourCurrent") : t("colourNew")) : t("colourAuto");

  return (
    <>
      <h3>{t("folderColour")}</h3>
      <p>{t("folderColourIntro", f.name)}</p>
      <div className="fcprev">
        <span className="bgsw" data-testid="folder-color-preview" style={{ backgroundImage: preview.css }} />
        <span className="fcnow" data-testid="folder-color-state">{state}</span>
      </div>
      {/* one row per colour set, shown as a strip of its colours; choosing one colours every book in the folder */}
      <div className="fcsets" role="radiogroup" aria-label={t("colourSets")}>
        {sets.map(({ p, mine }) => {
          const on = theme === p.id;
          return (
            <div className="fcset" key={p.id} data-set={p.id}>
              <button type="button" role="radio" aria-checked={on} className={`themeopt ${on ? "on" : ""}`} data-theme={p.id} title={p.colors.join("  ")} onClick={() => pickTheme(p.id)}>
                <span className="tn">{nameOf(p, mine)}</span>
                <span className="strip">{p.colors.map((c, i) => <i key={i} style={{ background: c }} />)}</span>
              </button>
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
      <div className="lbl fcown">{t("orOneColour")}</div>
      <div className="palrow">
        <input type="color" data-fc-pick aria-label={t("pickAnyColour")} value={hex || START} onChange={(e) => pickColour(e.target.value)} />
        <input type="text" data-fc-hex aria-label={t("hexCode")} value={text} placeholder={t("automatic")} spellCheck={false} maxLength={7} onChange={(e) => pickColour(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      </div>
      <div className="foot">
        {hasChoice && <button className="btn ghost fcauto" data-fc-auto onClick={() => apply({})}>{t("useAutomatic")}</button>}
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
