"use client";
import { useEffect, useRef } from "react";
import { useApp } from "@/store/app";
import { READMOO_CUT_AT, TRUNC_TAG } from "@/lib/text";
import { openDialog } from "./dialogs";
import { useT } from "@/lib/i18n";

function TruncatedBody({ n, close }: { n: number; close: () => void }) {
  const t = useT();
  const show = useRef<HTMLButtonElement>(null);
  useEffect(() => { show.current?.focus(); }, []);
  return (
    <div data-testid="trunc-popup">
      <h3>{t("truncPopupTitle")}</h3>
      <p data-testid="trunc-count">{t("truncPopupCount", n, TRUNC_TAG)}</p>
      <p>{t("truncTagHelp", READMOO_CUT_AT)}</p>
      <div className="foot">
        <button className="btn" data-ok onClick={close}>{t("ok")}</button>
        <button ref={show} className="btn primary" data-show onClick={() => { close(); useApp.getState().setMode({ type: "tag", id: TRUNC_TAG }); }}>{t("truncShowThem")}</button>
      </div>
    </div>
  );
}

/** Explains, after an import, that Readmoo's export cut some highlights short and how to fix them. */
export function openTruncatedDialog(n: number) {
  openDialog((close) => <TruncatedBody n={n} close={close} />);
}
