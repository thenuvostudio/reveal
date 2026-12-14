"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/store/app";
import { decodeBuffer, readmooRows, titleFromFilename } from "@/lib/csv";
import { bookById, folderOptionList, importRows, previewImport } from "@/lib/library";
import type { CsvRow } from "@/lib/types";
import { openDialog } from "./dialogs";
import { toast } from "./toast";
import { t, useT } from "@/lib/i18n";

interface Item { name: string; rows?: CsvRow[]; title: string; error?: string }

function ImportBody({ items, close }: { items: Item[]; close: () => void }) {
  const lib = useApp.getState().lib;
  const mode = useApp.getState().mode;
  const defFolder = mode.type === "folder" ? mode.id : mode.type === "book" ? bookById(lib, mode.id)?.folderId ?? null : null;
  const [titles, setTitles] = useState(items.map((i) => i.title));
  const [folder, setFolder] = useState(defFolder || "");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => { first.current?.focus(); first.current?.select(); }, []);
  const ok = items.some((i) => !i.error);
  const t = useT();
  const titleOf = (i: number) => titles[i].trim() || items[i].title;
  const usable = (j: number) => !items[j].error && !!items[j].rows;

  const doImport = () => {
    const st = useApp.getState();
    let added = 0, dup = 0, repeat = 0, cut = 0, lastBook: string | null = null;
    const batch = new Set<string>();
    items.forEach((it, i) => {
      if (it.error || !it.rows) return;
      const r = importRows(st.lib, titleOf(i), it.rows, folder || null, batch);
      added += r.added; dup += r.dup; repeat += r.repeat; cut += r.cut; lastBook = r.bookId;
    });
    close();
    st.clearSearch();
    if (lastBook) useApp.setState({ mode: { type: "book", id: lastBook, seed: 0 } });
    st.commit({ kind: "top" });
    st.celebrateImport(added, dup, cut, repeat);
  };

  return (
    <>
      <h3>{t("importFiles", items.length)}</h3>
      <p>{t("importIntro")}</p>
      {lib.folders.length > 0 && (
        <div className="imp-row" style={{ background: "var(--paper-2)" }}>
          <label htmlFor="impFolder">{t("importFolder")}</label>
          <select id="impFolder" value={folder} onChange={(e) => setFolder(e.target.value)}>
            <option value="">{t("importTopLevel")}</option>
            {folderOptionList(lib).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
          <div className="imp-info">{t("importExistingStay")}</div>
        </div>
      )}
      <datalist id="booklist">{lib.books.map((b) => <option key={b.id} value={b.title} />)}</datalist>
      {items.map((it, i) => {
        if (it.error) return <div key={i} className="imp-row err"><b>{it.name}</b><div className="imp-info" style={{ color: "#b3261e" }}>{it.error}</div></div>;
        const title = titles[i];
        // files above that go into the same book: their highlights are not new to this one
        const same = items.map((_, j) => j).filter((j) => j < i && usable(j) && titleOf(j) === titleOf(i));
        const p = previewImport(lib, titleOf(i), it.rows!, same.flatMap((j) => items[j].rows!));
        const exists = lib.books.some((b) => b.title === titleOf(i));
        const sameAs = same.length ? items[same[0]].name : null;
        return (
          <div key={i} className="imp-row">
            <label htmlFor={`imp-${i}`}>{t("importTitleFrom", it.name)}</label>
            <input id={`imp-${i}`} data-i={i} ref={i === items.findIndex((x) => !x.error) ? first : undefined} list="booklist" value={title}
              onChange={(e) => setTitles((ts) => ts.map((x, j) => (j === i ? e.target.value : x)))} onKeyDown={(e) => { if (e.key === "Enter") doImport(); }} />
            <div className="imp-info" data-info={i}>{t("importInfo", it.rows!.length, p.fresh, p.inLibrary, p.repeat, exists, sameAs)}</div>
            <div className="preview">“{it.rows![it.rows!.length - 1].text.split("\n")[0]}”</div>
          </div>
        );
      })}
      <div className="foot"><button className="btn" data-x onClick={close}>{t("cancel")}</button>{ok && <button className="btn primary" data-ok onClick={doImport}>{t("importBtn")}</button>}</div>
    </>
  );
}

export async function handleCSVFiles(fileList: FileList | File[]) {
  const files = [...fileList].filter((f) => /\.csv$/i.test(f.name) || f.type.includes("csv"));
  if (!files.length) { toast(t("chooseCsv")); return; }
  const items: Item[] = [];
  for (const f of files) {
    try { items.push({ name: f.name, rows: readmooRows(decodeBuffer(await f.arrayBuffer())), title: titleFromFilename(f.name) }); }
    catch (e) { items.push({ name: f.name, title: "", error: (e as Error).message }); }
  }
  openDialog((close) => <ImportBody items={items} close={close} />);
}
