"use client";
import { useApp } from "@/store/app";
import * as L from "@/lib/library";
import { downloadText } from "@/lib/exporters";
import { serialize, validateLib, mergeLib } from "@/lib/library";
import { choiceBox, confirmBox, promptName } from "./dialogs";
import { toast } from "./toast";
import { t } from "@/lib/i18n";
import { rerollSeed } from "@/lib/colors";
import { findPalette } from "@/lib/palettes";
import { bus } from "./bus";

const st = () => useApp.getState();

export function newFolder(parentId: string | null) {
  const parent = parentId ? L.folderById(st().lib, parentId) : undefined;
  promptName(parent ? t("newSubfolderIn", parent.name) : t("newFolder"), "", t("create"), (name) => {
    const lib = st().lib;
    lib.folders.push({ id: L.uid(), name, parentId: parent ? parent.id : null, collapsed: false });
    if (parent) L.expandTo(lib, parent.id);
    st().commit();
    toast(t("folderCreated", name));
  }, t("folderName"));
}
export function renameFolder(id: string) {
  const f = L.folderById(st().lib, id); if (!f) return;
  promptName(t("renameFolder"), f.name, t("save"), (v) => { f.name = v; st().commit(); });
}
export async function deleteFolderFlow(id: string) {
  const lib = st().lib, f = L.folderById(lib, id); if (!f) return;
  const nb = L.booksUnder(lib, id).length, nf = L.descendantIds(lib, id).size - 1;
  const where = f.parentId ? L.folderById(lib, f.parentId)?.name ?? null : null;
  if (!(await confirmBox(t("deleteFolderQ"), t("deleteFolderBody", f.name, nb, nf, where), t("deleteFolderBtn"), true))) return;
  L.deleteFolder(lib, id);
  st().commit();
}
export function renameBookFlow(id: string) {
  const b = L.bookById(st().lib, id); if (!b) return;
  promptName(t("renameBook"), b.title, t("save"), (v) => {
    const s = st();
    const merging = s.lib.books.some((x) => x.title === v && x.id !== id);
    const survivor = L.renameBook(s.lib, id, v);
    if (merging) {
      if (s.mode.type === "book" && s.mode.id === id) useApp.setState({ mode: { type: "book", id: survivor, seed: 0 } });
      toast(t("mergedInto", v));
    }
    s.commit();
  });
}
/* ---------- a book's background ---------- */
/** A new automatic colour for the book (from the colour theme, if one is on). */
export function rerollBookBg(id: string) {
  const s = st(), b = L.bookById(s.lib, id); if (!b) return;
  b.bgSeed = rerollSeed("b", b, findPalette(s.settings.theme, s.settings.customPalettes));
  s.commit();
}
/** Pick a picture for the book (App resizes it and stores it). */
export function pickBookImage(id: string) { bus.pickImage?.(id); }
export function removeBookImage(id: string) {
  const b = L.bookById(st().lib, id); if (!b?.bgImage) return;
  delete b.bgImage;
  st().commit();
  toast(t("imageRemoved"));
}

export async function deleteBookFlow(id: string) {
  const lib = st().lib, b = L.bookById(lib, id); if (!b) return;
  if (!(await confirmBox(t("deleteBookQ"), t("deleteBookBody", b.title, L.hlsOf(lib, id).length), t("deleteBookBtn"), true))) return;
  L.deleteBook(lib, id);
  st().commit();
  toast(t("bookDeleted"));
}
export function renameTagFlow(tag: string) {
  promptName(t("renameTag"), tag, t("save"), (v) => {
    const to = v.replace(/^#/, "");
    const s = st();
    L.renameTag(s.lib, tag, to);
    if (s.mode.type === "tag" && s.mode.id === tag) useApp.setState({ mode: { type: "tag", id: to, seed: 0 } });
    s.commit();
  });
}
export async function removeTagFlow(tag: string) {
  if (!(await confirmBox(t("removeTagQ"), t("removeTagBody", tag), t("remove"), true))) return;
  L.removeTag(st().lib, tag);
  st().commit();
}
export function moveItemFlow(type: "book" | "folder", id: string, target: string | null) {
  const lib = st().lib;
  if (type === "folder" && target && L.descendantIds(lib, id).has(target)) { toast(t("folderIntoItself")); return; }
  if (!L.moveItem(lib, type, id, target)) return;
  const name = type === "book" ? L.bookById(lib, id)?.title : L.folderById(lib, id)?.name;
  toast(type === "book" ? t("movedBook", name ?? "", target ? L.folderById(lib, target)?.name ?? "" : null) : t("movedFolder", name ?? ""));
  st().commit();
}

/* ---------- backup / restore ---------- */
export function downloadBackup() {
  downloadText(`reveal-backup-${new Date().toISOString().slice(0, 10)}.json`, serialize(st().lib), "application/json");
}
export async function restoreFromJSON(file: File) {
  try {
    const data = validateLib(JSON.parse(await file.text()));
    const cur = st().lib;
    let how: "merge" | "replace" | null = "replace";
    if (cur.highlights.length) {
      how = await choiceBox(t("restoreTitle"), t("restoreBody", data.highlights.length, data.books.length, cur.highlights.length),
        [{ label: t("mergeIntoCurrent"), value: "merge" as const, primary: true }, { label: t("replaceEverything"), value: "replace" as const, danger: true }]);
      if (!how) return;
    }
    if (how === "merge") { mergeLib(cur, data); st().replaceLib(cur); } else st().replaceLib(data);
    toast(t("restored"));
  } catch (e) { toast(t("restoreFailed", (e as Error).message)); }
}
export async function openLibraryFileFlow() {
  const msg = await st().openLibraryFile((count) => choiceBox(t("openFileTitle"), t("openFileBody", count),
    [{ label: t("mergeBoth"), value: "merge" as const, primary: true }, { label: t("replaceWithFile"), value: "replace" as const, danger: true }]));
  if (msg) toast(msg); else if (msg === null) toast(t("openedFile", st().lib.highlights.length));
}
export async function linkFileFlow() {
  const msg = await st().linkNewFile();
  if (msg) toast(msg); else if (msg === null) toast(t("linkedFile", st().file.handle?.name ?? ""));
}
export async function wipeLibrary() {
  if (!(await confirmBox(t("wipeQ"), t("wipeBody"), t("wipeBtn"), true))) return;
  st().replaceLib(L.emptyLib());
}
