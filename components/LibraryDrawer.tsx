"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useApp, fsSupported } from "@/store/app";
import { allTags, bookById, booksIn, booksUnder, childFolders, descendantIds, folderById } from "@/lib/library";
import { cls } from "@/lib/colors";
import { bus } from "./bus";
import { toast } from "./toast";
import * as A from "./libraryActions";
import { drawerVars } from "@/lib/palettes";
import { READMOO_CUT_AT, TRUNC_TAG } from "@/lib/text";
import { useDrawerFocus } from "./useDrawerFocus";
import { openFolderColorDialog } from "./FolderColorDialog";

/** On phones the full-screen Library drawer is tinted with the "Plants" set (see the phone block in globals.css). */
const PHONE_COLORS = drawerVars("plants");

interface SubItem { label: string; run: () => void; current?: boolean; depth?: number }
interface MenuItem { label: string; run?: () => void; danger?: boolean; sub?: SubItem[] }
/** The ⋯ button's box; the menu opens just below it, or just above when there is no room below. */
type Menu = { at: { left: number; top: number; bottom: number }; items: (MenuItem | "-")[] } | null;
/** Where an open submenu sits: beside the menu (right or left), or over it when neither side has room (phones). */
type Sub = { i: number; side: "right" | "left" | "over"; top: number; viaKey: boolean } | null;
const SUB_W = 240;
const DND = "application/x-reveal-item";

export default function LibraryDrawer() {
  const open = useApp((s) => s.drawer === "library");
  const lib = useApp((s) => s.lib);
  const version = useApp((s) => s.version);
  const treeVersion = useApp((s) => s.treeVersion);
  const mode = useApp((s) => s.mode);
  const file = useApp((s) => s.file);
  const [menu, setMenuRaw] = useState<Menu>(null);
  const [sub, setSub] = useState<Sub>(null);
  const setMenu = (m: Menu) => { setSub(null); setMenuRaw(m); };
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const subRef = useRef<HTMLDivElement>(null);
  const asideRef = useRef<HTMLElement>(null);
  useDrawerFocus(open, asideRef, "#brandBtn");
  void version; void treeVersion;

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(null); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      if (sub) closeSub(true); else setMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [menu, sub]);
  useEffect(() => { if (!open) setMenu(null); }, [open]);
  // place the menu from its real size: below the ⋯ button, or right above it when it would run off the bottom
  useLayoutEffect(() => {
    const el = menuRef.current; if (!menu || !el) return;
    const { width: w, height: h } = el.getBoundingClientRect(), { at } = menu;
    const below = at.bottom + 6, above = at.top - 6 - h;
    el.style.left = `${Math.max(8, Math.min(at.left, innerWidth - w - 8))}px`;
    el.style.top = `${below + h <= innerHeight - 8 || above < 8 ? Math.max(8, Math.min(below, innerHeight - 8 - h)) : above}px`;
    el.style.visibility = "";
  }, [menu]);
  // keep an open submenu inside the window, and focus its first item when opened from the keyboard
  useLayoutEffect(() => {
    const el = subRef.current; if (!sub || !el) return;
    const over = el.getBoundingClientRect().bottom - (innerHeight - 8);
    if (over > 0) el.style.top = `${sub.top - over}px`;
    if (sub.viaKey) el.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
  }, [sub]);

  const openSub = (i: number, btn: HTMLElement, viaKey = false) => {
    const r = menuRef.current!.getBoundingClientRect();
    const side = r.right + 4 + SUB_W <= innerWidth ? "right" : r.left - 4 - SUB_W >= 0 ? "left" : "over";
    setSub({ i, side, top: side === "over" ? 0 : btn.offsetTop - 6, viaKey });
  };
  const closeSub = (refocus: boolean) => {
    const i = sub?.i; setSub(null);
    if (refocus && i != null) menuRef.current?.querySelector<HTMLButtonElement>(`[data-mi="${i}"]`)?.focus();
  };

  const go = (type: "book" | "folder" | "tag", id: string) => { useApp.getState().setDrawer(null); useApp.getState().setMode({ type, id }); };
  const showMenu = (e: React.MouseEvent, items: (MenuItem | "-")[]) => {
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu({ at: { left: r.left, top: r.top, bottom: r.bottom }, items });
  };
  /** Where a book or folder can move to: the top level, then the folder tree (a folder never into itself or its subfolders). */
  const moveTargets = (type: "book" | "folder", id: string): SubItem[] | undefined => {
    const cur = (type === "book" ? bookById(lib, id)?.folderId : folderById(lib, id)?.parentId) ?? null;
    const skip = type === "folder" ? descendantIds(lib, id) : new Set<string>();
    const out: SubItem[] = [{ label: type === "book" ? "Top level (no folder)" : "Top level", current: cur === null, run: () => A.moveItemFlow(type, id, null) }];
    (function walk(pid: string | null, depth: number) {
      childFolders(lib, pid).forEach((f) => {
        if (skip.has(f.id)) return;
        out.push({ label: "📁 " + f.name, depth, current: cur === f.id, run: () => A.moveItemFlow(type, id, f.id) });
        walk(f.id, depth + 1);
      });
    })(null, 0);
    return out.length > 1 ? out : undefined; // nowhere else to go
  };
  const moveItem = (type: "book" | "folder", id: string): MenuItem[] => {
    const t = moveTargets(type, id);
    return t ? [{ label: type === "book" ? "📁 Move to folder" : "📁 Move to", sub: t }] : [];
  };
  const bookMenu = (id: string): (MenuItem | "-")[] => [
    { label: "✏️ Rename…", run: () => A.renameBookFlow(id) },
    ...moveItem("book", id),
    "-",
    { label: "🗑 Delete book…", danger: true, run: () => A.deleteBookFlow(id) },
  ];
  const folderMenu = (id: string): (MenuItem | "-")[] => [
    { label: "✏️ Rename…", run: () => A.renameFolder(id) },
    { label: "＋ New subfolder…", run: () => A.newFolder(id) },
    { label: "🎨 Colour…", run: () => openFolderColorDialog(id) },
    ...moveItem("folder", id),
    "-",
    { label: "🗑 Delete folder…", danger: true, run: () => A.deleteFolderFlow(id) },
  ];
  const tagMenu = (t: string): (MenuItem | "-")[] => [
    { label: "✏️ Rename tag…", run: () => A.renameTagFlow(t) },
    { label: "🗑 Remove from all highlights…", danger: true, run: () => A.removeTagFlow(t) },
  ];

  /* drag & drop */
  const dragProps = (kind: "book" | "folder", id: string) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { e.dataTransfer.setData(DND, JSON.stringify({ type: kind, id })); e.dataTransfer.effectAllowed = "move"; setDragging(kind + id); },
    onDragEnd: () => { setDragging(null); setDropTarget(null); },
  });
  const dropProps = (target: string) => ({
    onDragOver: (e: React.DragEvent) => { if (![...e.dataTransfer.types].includes(DND)) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDropTarget(target); },
    onDragLeave: (e: React.DragEvent) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropTarget((t) => (t === target ? null : t)); },
    onDrop: (e: React.DragEvent) => {
      if (![...e.dataTransfer.types].includes(DND)) return;
      e.preventDefault(); e.stopPropagation(); setDropTarget(null);
      try { const it = JSON.parse(e.dataTransfer.getData(DND)); A.moveItemFlow(it.type, it.id, target || null); } catch { /* ignore */ }
    },
  });

  const counts = new Map<string, number>();
  lib.highlights.forEach((h) => counts.set(h.bookId, (counts.get(h.bookId) || 0) + 1));
  const active = (t: string, id: string) => (mode.type === t && mode.id === id ? "active" : "");
  const pad = (d: number) => ({ paddingLeft: 8 + d * 18 });
  const More = ({ items }: { items: (MenuItem | "-")[] }) => <button className="more" data-more aria-label="More" onClick={(e) => showMenu(e, items)}>⋯</button>;
  const bookRow = (b: (typeof lib.books)[number], d: number) => (
    <div key={b.id} className={`lrow book ${active("book", b.id)} ${dragging === "book" + b.id ? "dragging-row" : ""}`} style={pad(d)} data-kind="book" data-id={b.id} title={b.title}
      onClick={() => go("book", b.id)} {...dragProps("book", b.id)}>
      <span className="caret-sp" /><span className={`sw bgb-${cls(b.id)}`} /><span className="t">{b.title}</span><span className="c">{counts.get(b.id) || 0}</span><More items={bookMenu(b.id)} />
    </div>
  );
  const tree = (pid: string | null, d: number): React.ReactNode[] => childFolders(lib, pid).flatMap((f) => {
    const kids = childFolders(lib, f.id).length + booksIn(lib, f.id).length;
    return [
      <div key={f.id} className={`lrow folder ${active("folder", f.id)} ${dropTarget === f.id ? "drop-target" : ""} ${dragging === "folder" + f.id ? "dragging-row" : ""}`} style={pad(d)}
        data-kind="folder" data-id={f.id} title={f.name} onClick={() => go("folder", f.id)} {...dragProps("folder", f.id)} {...dropProps(f.id)}>
        <span className={`caret ${f.collapsed ? "" : "open"} ${kids ? "" : "empty"}`} data-caret aria-label={f.collapsed ? "Expand" : "Collapse"}
          onClick={(e) => { e.stopPropagation(); useApp.getState().toggleFolder(f.id); }}>▸</span>
        <span className={`sw bgf-${cls(f.id)}`} /><span className="t">{f.name}</span><span className="c">{booksUnder(lib, f.id).length} 📖</span><More items={folderMenu(f.id)} />
      </div>,
      ...(f.collapsed ? [] : [...tree(f.id, d + 1), ...booksIn(lib, f.id).map((b) => bookRow(b, d + 1))]),
    ];
  });
  const tags = allTags(lib);

  /* library file & backup */
  const fileItems: (MenuItem | "-")[] = [];
  if (file.handle && !file.ok) fileItems.push({ label: "🔌 Reconnect to " + file.handle.name, run: async () => { if (await useApp.getState().reconnectFile()) toast("Reconnected"); } });
  if (fsSupported()) fileItems.push({ label: "💾 Save library to a file & auto-save…", run: A.linkFileFlow }, { label: "📂 Open library file…", run: A.openLibraryFileFlow });
  fileItems.push("-", { label: "⬇ Download backup (.json)", run: A.downloadBackup }, { label: "♻️ Restore or merge from backup…", run: () => bus.pickJSON?.() });
  if (file.handle) fileItems.push("-", { label: "Stop auto-saving to file", run: async () => { await useApp.getState().unlinkFile(); toast("Stopped auto-saving. The file itself is untouched."); } });
  fileItems.push("-", { label: "🗑 Delete entire library…", danger: true, run: A.wipeLibrary });
  const fst = file.handle ? (file.ok ? "on" : "warn") : "";
  const fhint = file.handle
    ? (file.ok ? `Linked to “${file.handle.name}”. Every change is written to it automatically.${file.lastSave ? " Last saved " + file.lastSave.toLocaleTimeString() + "." : ""}` : `Linked to “${file.handle.name}”, but the browser needs your permission again to write to it.`)
    : (fsSupported() ? "Link your library to a .json file (for example next to this app, or in Dropbox) to carry it anywhere." : "");

  return (
    <aside className={`drawer left ${open ? "open" : ""}`} id="library" ref={asideRef} inert={!open} style={PHONE_COLORS} aria-label="Library" aria-hidden={!open} data-testid="library">
      <div className="dh"><h2>Library</h2><button className="x" data-close aria-label="Close library" onClick={() => useApp.getState().setDrawer(null)}>×</button></div>
      {open && (
        <div className="db" id="libBody">
          <div className={`lsec ${dropTarget === "" ? "drop-target" : ""}`} title="Drop a book or folder here to move it to the top level" {...dropProps("")}>
            <span>Books · {lib.books.length}</span>
            <span className="acts"><button data-lib="new-folder" onClick={() => A.newFolder(null)}>＋ Folder</button><button data-lib="import" onClick={() => bus.pickCSV?.()}>＋ Import</button></span>
          </div>
          {lib.books.length || lib.folders.length ? [...tree(null, 0), ...booksIn(lib, null).map((b) => bookRow(b, 0))] : <div className="lempty">No books yet. Import a Readmoo CSV to start.</div>}
          <div className="lsec"><span>Tags · {tags.length}</span></div>
          {tags.length ? tags.map(([t, c]) => (
            <div key={t} className={`lrow tag ${active("tag", t)}`} data-kind="tag" data-id={t} onClick={() => go("tag", t)}>
              <span className="caret-sp" /><span className="t"># {t}</span><span className="c">{c}</span><More items={tagMenu(t)} />
            </div>
          )).flatMap((row, i) => tags[i][0] === TRUNC_TAG
            ? [row, <div key="trunc-help" className="taghelp" data-testid="trunc-help">These highlights were cut short by Readmoo&apos;s CSV export, which keeps only the first {READMOO_CUT_AT} characters. Open each one in Readmoo, copy the full highlight, and paste it in with ✏️ Edit. Remove the tag once it&apos;s fixed.</div>]
            : [row]) : <div className="lempty">Click a quote, then “# Tag” to add tags.</div>}
          <div id="fileSec">
            <div className="lsec"><span>Library file &amp; backup</span><span className={`fstat ${fst}`}><i />{file.handle ? (file.ok ? "Auto-saving" : "Needs permission") : "Saved in this browser"}</span></div>
            {fhint && <div className="fhint">{fhint}</div>}
            <div className="fbtns">
              {fileItems.map((it, i) => it === "-" ? <hr key={i} /> : <button key={i} className={`dbtn ${it.danger ? "danger" : ""}`} data-file={i} onClick={it.run}>{it.label}</button>)}
            </div>
          </div>
        </div>
      )}
      {menu && (
        <div className="pop" role="menu" ref={menuRef} style={{ left: menu.at.left, top: menu.at.bottom + 6, visibility: "hidden" }} data-testid="row-menu">
          {menu.items.map((it, i) => it === "-" ? <hr key={i} /> : it.sub ? (
            <button key={i} role="menuitem" data-mi={i} aria-haspopup="menu" aria-expanded={sub?.i === i} className={`has-sub ${sub?.i === i ? "on" : ""}`}
              onMouseEnter={(e) => { if (sub?.i !== i) openSub(i, e.currentTarget); }}
              onClick={(e) => { const kb = !e.detail; if (sub?.i !== i) openSub(i, e.currentTarget, kb); else if (kb) closeSub(false); }}
              onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); openSub(i, e.currentTarget, true); } }}>
              {it.label}<span className="chev" aria-hidden>▸</span>
            </button>
          ) : (
            <button key={i} role="menuitem" data-mi={i} className={it.danger ? "danger" : ""} onMouseEnter={() => sub && setSub(null)} onClick={() => { setMenu(null); it.run?.(); }}>{it.label}</button>
          ))}
          {sub && (() => {
            const parent = menu.items[sub.i] as MenuItem;
            return (
              <div className={`pop sub ${sub.side}`} role="menu" aria-label={parent.label.replace(/^\S+\s/, "")} ref={subRef} style={{ top: sub.top }} data-testid="row-submenu"
                onKeyDown={(e) => { if (e.key === "ArrowLeft") { e.preventDefault(); closeSub(true); } }}>
                {sub.side === "over" && <><button className="back" onClick={() => closeSub(true)}>‹ Back</button><hr /></>}
                {parent.sub!.map((s, j) => (
                  <button key={j} role="menuitem" disabled={s.current} className={s.current ? "current" : ""} style={{ paddingLeft: 10 + (s.depth || 0) * 16 }}
                    onClick={() => { setMenu(null); s.run(); }}>
                    <span className="t">{s.label}</span>{s.current && <span className="chk" aria-label="(current)">✓</span>}
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      )}
    </aside>
  );
}
