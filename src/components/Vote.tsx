"use client";
import { useState } from "react";
import { useWallet } from "./wallet";
import { useT } from "./LangProvider";

/** People's-choice vote on one entry. Signed, free, and separate from the sponsor's pick. */
export function Vote({ bounty, entrant, votes }: { bounty: number; entrant: string; votes: Record<string, string> }) {
  const w = useWallet();
  const { t, f } = useT();
  const [all, setAll] = useState(votes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = Object.values(all).filter((e) => e === entrant).length;
  const mine = w.address ? all[w.address] === entrant : false;
  async function vote() {
    if (!w.address) return w.openSignIn();
    setBusy(true); setError(null);
    try {
      setAll((await w.signedPost<{ votes: Record<string, string> }>(`/api/votes/${bounty}`, { entrant })).votes);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="vote">
      <button type="button" className={`vote-btn${mine ? " vote-mine" : ""}`} onClick={vote} disabled={busy || mine} aria-pressed={mine}>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M6 1.5 7.4 4.4l3.1.4-2.3 2.2.6 3.1L6 8.6 3.2 10.1l.6-3.1L1.5 4.8l3.1-.4Z" fill="currentColor" /></svg>
        {mine ? t("Your pick") : busy ? t("Signing…") : t("Vote")} · {f.num(count)}
      </button>
      {error && <span className="vote-err" role="alert">{error}</span>}
    </span>
  );
}
