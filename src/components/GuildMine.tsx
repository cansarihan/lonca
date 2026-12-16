"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { rankOf } from "@/lib/format";
import { api, useWallet } from "./wallet";
import { Mark } from "./Mark";

type Mine = {
  wins: { id: number; title: string; rank: number; amount: number }[];
  entries: { id: number; title: string; status: number; deadline: number; rejected: boolean }[];
  posted: { id: number; title: string; status: number; total: number; submissions: number }[];
};

/** Guild rank from what the contract paid you: apprentice, journeyman after a first win, master after five. */
function useMine() {
  const { address } = useWallet();
  const [mine, setMine] = useState<Mine | null>(null);
  useEffect(() => {
    setMine(null);
    if (address) api<Mine>(`/api/me?address=${address}`).then(setMine).catch(() => {});
  }, [address]);
  return mine;
}

const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function GuildGreeting({ open }: { open: number }) {
  const w = useWallet();
  const mine = useMine();
  return (
    <div>
      <p className="hello">
        {w.address ? <>Hi {w.profile?.name ?? "there"}, your place in the guild: <b>{rankOf(mine?.wins.length ?? 0)}</b>{!w.profile?.name && <> · <Link href="/welcome" className="inline-link">Finish setting up</Link></>}</> : <>Every prize here is sealed in escrow before anyone starts.</>}
      </p>
      <h1>{open === 1 ? "One bounty is" : `${open} bounties are`} waiting in the guild today.</h1>
    </div>
  );
}

/** The balance stack: pending prizes, XLM, and what you have earned, on the lime card. */
export function BalanceStack() {
  const w = useWallet();
  const mine = useMine();
  if (!w.address) {
    return (
      <div className="purse purse-empty">
        <div className="purse-main">
          <span className="purse-label">Your purse <Mark size={22} color="#0b0c0b" /></span>
          <b className="purse-big">0<small>.00 USDC</small></b>
          <span>Sign in to see what you hold and what you have won.</span>
          <button type="button" className="btn btn-ink btn-sm" onClick={w.openSignIn}>Sign in</button>
        </div>
      </div>
    );
  }
  const earned = (mine?.wins ?? []).reduce((a, x) => a + x.amount, 0);
  const waiting = (mine?.entries ?? []).filter((e) => e.status === 0 && !e.rejected).length;
  const [whole, cents] = money(earned).split(".");
  const short = `${w.address.slice(0, 4)}…${w.address.slice(-4)}`;
  return (
    <div className="purse">
      <div className="purse-tab purse-tab-1"><span>Entries in play</span><span>{waiting}</span></div>
      <div className="purse-tab purse-tab-2"><span>Wallet</span><span>{money(w.account?.usdc ?? 0)} USDC · {money(w.account?.xlm ?? 0)} XLM</span></div>
      <div className="purse-main">
        <span className="purse-label">You earned <Mark size={22} color="#0b0c0b" /></span>
        <b className="purse-big">{whole}<small>.{cents} USDC</small></b>
        <span>{mine ? `${mine.wins.length} ${mine.wins.length === 1 ? "win" : "wins"} paid by the contract` : "Reading the contract…"}</span>
        <span className="purse-foot"><span className="mono">{short}</span><span>Stellar testnet</span></span>
      </div>
    </div>
  );
}

/** Your open entries and bounties you funded, each with a five-step progress bar. */
export function InProgress() {
  const w = useWallet();
  const mine = useMine();
  if (!w.address || !mine) return null;
  const now = Date.now() / 1000;
  const items = [
    ...mine.entries.filter((e) => e.status === 0).map((e) => ({
      id: e.id, title: e.title, who: "You entered",
      badge: e.rejected ? "Marked as spam" : e.deadline < now ? "Awaiting results" : "Entry in",
      tone: e.rejected ? "bad" : e.deadline < now ? "wait" : "ok",
      step: e.deadline < now ? 4 : 2, left: e.deadline < now ? "Sponsor is judging" : "You can still update it",
    })),
    ...mine.posted.filter((p) => p.status === 0).map((p) => ({
      id: p.id, title: p.title, who: "You funded", badge: `${p.submissions} ${p.submissions === 1 ? "entry" : "entries"}`, tone: "ok", step: 3, left: `${p.total} USDC sealed`,
    })),
  ].slice(0, 4);
  if (!items.length) return null;
  return (
    <section className="tile" aria-labelledby="wip">
      <div className="tile-head"><h2 id="wip">Your work in progress</h2><Link href="/me" className="tile-link">See all</Link></div>
      <div className="wip">
        {items.map((it) => (
          <Link key={`${it.who}${it.id}`} href={`/b/${it.id}`} className="wip-card">
            <span className="wip-top"><span className="muted">{it.who}</span><span className={`wip-badge wip-${it.tone}`}>{it.badge}</span></span>
            <span className="wip-title">{it.title}</span>
            <span className="wip-meta"><span>{it.left}</span></span>
            <span className="wip-bar" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < it.step ? "on" : undefined} />)}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
