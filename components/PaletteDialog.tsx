"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { uid } from "@/lib/library";
import { MAX_COLORS, MIN_COLORS, allPalettes, normalizeHex, type Palette } from "@/lib/palettes";
import { confirmBox, openDialog } from "./dialogs";
import { toast } from "./toast";
import { t, useT } from "@/lib/i18n";

const START = ["#A65F45", "#6B4E3A"]; // terracotta, umber: a sensible first pair

function PaletteBody({ existing, close }: { existing?: Palette; close: () => void }) {
  const [name, setName] = useState(existing?.name ?? "");
  const [rows, setRows] = useState<string[]>(existing ? [...existing.colors] : START);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); first.current?.select(); }, []);
  useT();
  const setRow = (i: number, v: string) => setRows((rs) => rs.map((x, j) => (j === i ? v : x)));

  const save = () => {
    const st = useApp.getState();
    const custom = st.settings.customPalettes;
    const n = name.trim();
    if (!n) { toast(t("setNeedsName")); return; }
    if (allPalettes(custom).some((p) => p.id !== existing?.id && p.name.toLowerCase() === n.toLowerCase())) { toast(t("setExists", n)); return; }
    const bad = rows.find((r) => !normalizeHex(r));
    if (bad !== undefined) { toast(t("notAColour", bad)); return; }
    const colors = rows.map((r) => normalizeHex(r)!);
    close();
    if (existing) {
      st.setSettings({ customPalettes: custom.map((p) => (p.id === existing.id ? { ...p, name: n, colors } : p)) });
    } else {
      const p: Palette = { id: "c" + uid(), name: n, colors };
      st.setSettings({ customPalettes: [...custom, p] });
    }
    toast(t("setSaved", n));
  };

  return (
    <>
      <h3>{existing ? t("editSetTitle") : t("newSetTitle")}</h3>
      <p>{t("setIntro")}</p>
      <div className="imp-row" style={{ border: 0, padding: 0, background: "none" }}>
        <label htmlFor="palName">{t("name")}</label>
        <input id="palName" ref={first} value={name} placeholder={t("setNamePlaceholder")} style={{ fontFamily: "var(--sans)" }} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
      </div>
      <div className="palstrip" data-testid="pal-preview">{rows.map((r, i) => <i key={i} style={{ background: normalizeHex(r) || "transparent" }} />)}</div>
      <div id="palRows">
        {rows.map((r, i) => (
          <div className="palrow" key={i}>
            <input type="color" data-pc={i} aria-label={t("colourN", i + 1)} value={normalizeHex(r) || "#000000"} onChange={(e) => setRow(i, e.target.value)} />
            <input type="text" data-ph={i} aria-label={t("hexOfColourN", i + 1)} value={r} spellCheck={false} maxLength={7} onChange={(e) => setRow(i, e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") save(); }} />
            <button className="btn ghost" data-prm={i} aria-label={t("removeColourN", i + 1)} title={t("remove")} disabled={rows.length <= MIN_COLORS} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
      </div>
      <button className="btn" data-padd disabled={rows.length >= MAX_COLORS} onClick={() => setRows((rs) => [...rs, rs[rs.length - 1]])}>{t("addColour")}</button>
      <span className="palhint">{t("colourRange", MIN_COLORS, MAX_COLORS)}</span>
      <div className="foot"><button className="btn" data-x onClick={close}>{t("cancel")}</button><button className="btn primary" data-ok onClick={save}>{t("save")}</button></div>
    </>
  );
}

export function openPaletteDialog(existing?: Palette) {
  openDialog((close) => <PaletteBody existing={existing} close={close} />);
}

export async function deletePaletteFlow(p: Palette) {
  if (!(await confirmBox(t("deleteSetQ"), t("deleteSetBody", p.name), t("delete"), true))) return;
  const st = useApp.getState();
  st.setSettings({ customPalettes: st.settings.customPalettes.filter((x) => x.id !== p.id) });
  // folders that used it go back to automatic colours
  const users = st.lib.folders.filter((f) => f.theme === p.id);
  if (users.length) { users.forEach((f) => delete f.theme); st.commit(); }
  toast(t("setDeleted"));
}
