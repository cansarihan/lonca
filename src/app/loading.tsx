"use client";
import { useT } from "@/components/LangProvider";

/** Shown the moment a link is clicked, while the next page is read from the chain. */
export default function Loading() {
  const { t } = useT();
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="page-loading-bar" />
      <div className="ld" aria-hidden>
        <span className="ld-ring" />
        <span className="ld-ring ld-ring-2" />
        <span className="ld-orbit"><i /><i /><i /></span>
        <span className="ld-tile"><img src="/mascot/still.png" alt="" width={46} height={66} /></span>
      </div>
      <p className="ld-text">{t("Reading the ledger")}<span className="ld-dots"><i>.</i><i>.</i><i>.</i></span></p>
      <span className="sr">{t("Loading")}</span>
    </div>
  );
}
