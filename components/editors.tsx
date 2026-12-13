"use client";
import { useEffect, useRef, useState } from "react";
import type { Highlight } from "@/lib/types";
import { useApp } from "@/store/app";
import { allTags, bookById } from "@/lib/library";
import { disp, esc } from "@/lib/text";
import { applyFormat, HL_COLORS, htmlForEditor, rgba, sanitizeEditor, type HlColor } from "@/lib/richtext";
import { confirmBox, openDialog } from "./dialogs";
import { toast } from "./toast";
import { t, useT } from "@/lib/i18n";

/** True while an edit/note dialog is open (used to warn before closing the tab). */
export let editorOpen = false;

/** Saves the editor's content into `h`. Returns false if the text is empty. */
function applyTextEdit(h: Highlight, ed: HTMLElement): boolean {
  const { html, plain } = sanitizeEditor(ed);
  if (!plain.trim()) return false;
  if (html === esc(h.text)) { delete h.html; delete h.plain; delete h.editedAt; }
  else if (html !== h.html) { h.html = html; h.plain = plain; h.editedAt = new Date().toISOString(); }
  return true;
}

function EditBody({ h, close }: { h: Highlight; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const b = bookById(useApp.getState().lib, h.bookId);
  useT();
  useEffect(() => {
    const ed = ref.current!;
    ed.innerHTML = htmlForEditor(h);
    ed.focus();
    const r = document.createRange(); r.selectNodeContents(ed); r.collapse(false);
    const sel = getSelection(); sel?.removeAllRanges(); sel?.addRange(r);
  }, [h]);
  const save = () => {
    if (!applyTextEdit(h, ref.current!)) { toast(t("emptyHighlight")); return; }
    close(); useApp.getState().commit(); toast(t("hlUpdated"));
  };
  const revert = async () => {
    if (!(await confirmBox(t("revertQ"), t("revertBody"), t("revert"), true))) return;
    delete h.html; delete h.plain; delete h.editedAt;
    close(); useApp.getState().commit(); toast(t("revertedText"));
  };
  const fmt = (cmd: string, color?: HlColor | "") => { const m = applyFormat(ref.current!, cmd, color); if (m) toast(m); };
  const keep = (e: React.MouseEvent) => e.preventDefault(); // keep the text selection when clicking the toolbar
  return (
    <>
      <h3>{t("editHighlight")}</h3>
      <p>{b?.title}{h.chapter ? ` · ${t("chapter", h.chapter)}` : ""}{h.date ? ` · ${h.date}` : ""}</p>
      <div className="rte">
        <div className="rte-bar" onMouseDown={keep}>
          <button data-cmd="bold" title={t("bold")} onClick={() => fmt("bold")}><b>B</b></button>
          <button data-cmd="italic" title={t("italic")} onClick={() => fmt("italic")}><i style={{ fontFamily: "Georgia,serif" }}>I</i></button>
          <button data-cmd="underline" title={t("underline")} onClick={() => fmt("underline")}><u>U</u></button>
          <button data-cmd="strikeThrough" title={t("strike")} onClick={() => fmt("strikeThrough")}><s>S</s></button>
          <span className="sep" />
          {(Object.keys(HL_COLORS) as HlColor[]).map((k) => {
            const c = HL_COLORS[k];
            return <button key={k} className="sw" data-cmd="hilite" data-color={k} title={t("hlColour", k)} style={{ background: rgba([c[0], c[1], c[2], 0.9]) }} onClick={() => fmt("hilite", k)} />;
          })}
          <button className="sw none" data-cmd="hilite" data-color="" title={t("removeHlColour")} onClick={() => fmt("hilite", "")} />
          <span className="sep" />
          <button data-cmd="removeFormat" title={t("clearFormatTitle")} onClick={() => fmt("removeFormat")}>{t("clearFormat")}</button>
          <button data-cmd="undo" title={t("undo")} onClick={() => fmt("undo")}>↶</button>
          <button data-cmd="redo" title={t("redo")} onClick={() => fmt("redo")}>↷</button>
        </div>
        <div className="rte-body" ref={ref} contentEditable suppressContentEditableWarning spellCheck={false} data-rte={h.id}
          onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, e.clipboardData.getData("text/plain")); }}
          onKeyDown={(e) => {
            if ((e.key === "Enter" && (e.ctrlKey || e.metaKey)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s")) { e.preventDefault(); save(); }
          }} />
        <div className="rte-foot">{t("rteFoot")}</div>
      </div>
      <div className="foot">
        {h.html && <button className="btn ghost danger" data-revert onClick={revert} title={t("revertTitle")}>{t("revertOriginal")}</button>}
        <span className="spacer" />
        <button className="btn" data-x onClick={close}>{t("cancel")}</button>
        <button className="btn primary" data-ok onClick={save}>{t("save")}</button>
      </div>
    </>
  );
}
export function openEditor(h: Highlight) {
  editorOpen = true;
  openDialog((close) => <EditBody h={h} close={close} />, { wide: true, onClose: () => { editorOpen = false; } });
}

function NoteBody({ h, close }: { h: Highlight; close: () => void }) {
  const [v, setV] = useState(h.note);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const t = ref.current!; t.focus(); t.setSelectionRange(t.value.length, t.value.length); }, []);
  const save = (val = v) => { h.note = val.trim(); close(); useApp.getState().commit(); toast(h.note ? t("noteSaved") : t("noteRemoved")); };
  const text = disp(h);
  useT();
  return (
    <>
      <h3>{h.note ? t("editNote") : t("addNote")}</h3>
      <p style={{ fontFamily: "var(--serif)" }} lang="zh-Hant">“{text.slice(0, 90)}{text.length > 90 ? "…" : ""}”</p>
      {h.readmooNote && <p><b>{t("readmooNoteColon")}</b> {h.readmooNote}</p>}
      <textarea id="noteTa" ref={ref} value={v} placeholder={t("notePlaceholder")} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } }} />
      <div className="foot">
        {h.note && <button className="btn ghost danger" data-clear onClick={() => save("")}>{t("removeNote")}</button>}
        <span className="spacer" />
        <span style={{ fontSize: 12, color: "var(--ink-3)" }}>{t("ctrlEnterSave")}</span>
        <button className="btn" data-x onClick={close}>{t("cancel")}</button>
        <button className="btn primary" data-ok onClick={() => save()}>{t("save")}</button>
      </div>
    </>
  );
}
export function openNoteEditor(h: Highlight) {
  editorOpen = true;
  openDialog((close) => <NoteBody h={h} close={close} />, { onClose: () => { editorOpen = false; } });
}

function TagBody({ h, close }: { h: Highlight; close: () => void }) {
  const [tags, setTags] = useState<string[]>(h.tags);
  const [v, setV] = useState("");
  useT();
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  // write through to the highlight as tags change; the dialog's onClose commits
  useEffect(() => { h.tags = tags; }, [tags, h]);
  const merged = (cur: string[], s: string) => {
    const vals = s.split(/[,，]/).map((x) => x.trim().replace(/^#/, "")).filter(Boolean);
    return [...cur, ...vals.filter((x, i) => !cur.includes(x) && vals.indexOf(x) === i)];
  };
  const add = (s: string) => setTags((cur) => merged(cur, s));
  const finish = () => { h.tags = v.trim() ? merged(tags, v) : tags; close(); };
  const lib = useApp.getState().lib;
  const others = allTags(lib).map(([t]) => t).filter((t) => !tags.includes(t)).slice(0, 14);
  return (
    <>
      <h3>{t("tags")}</h3>
      <p>{t("tagsHelp")}</p>
      <div className="tagchips" id="tagChips">
        {tags.length ? tags.map((tag) => (
          <span key={tag} className="tg">#{tag}<button data-rm={tag} title={t("remove")} aria-label={t("removeTagNamed", tag)} onClick={() => setTags((c) => c.filter((x) => x !== tag))}>×</button></span>
        )) : <span style={{ fontSize: 13, color: "var(--ink-3)" }}>{t("noTagsYet")}</span>}
      </div>
      <div className="imp-row" style={{ padding: 0, border: 0, background: "none" }}>
        <input id="tagIn" ref={ref} list="tagList" value={v} placeholder={t("addTagPlaceholder")} style={{ fontFamily: "var(--sans)" }} onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (v.trim()) { add(v); setV(""); } else finish(); } }} />
      </div>
      <datalist id="tagList">{allTags(lib).map(([t]) => <option key={t} value={t} />)}</datalist>
      {others.length > 0 && <div className="tagsugg" id="tagSugg">{others.map((t) => <button key={t} data-add={t} onClick={() => add(t)}>+ {t}</button>)}</div>}
      <div className="foot"><button className="btn primary" data-ok onClick={finish}>{t("done")}</button></div>
    </>
  );
}
export function openTagEditor(h: Highlight) {
  const before = h.tags.join("\u0001");
  openDialog((close) => <TagBody h={h} close={close} />, {
    onClose: () => { if (h.tags.join("\u0001") !== before) useApp.getState().commit(); },
  });
}
