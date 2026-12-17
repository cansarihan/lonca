"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { rankOf } from "@/lib/format";
import { api, useWallet } from "./wallet";
import { Mark } from "./Mark";
import { useT } from "./LangProvider";
import { LOCALE } from "@/lib/t";
import type { Lang } from "@/lib/i18n";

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

/** Two decimals, always, with the visitor's separators; the cents are drawn smaller. */
const money = (n: number, lang: Lang) => new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

export function GuildGreeting({ open }: { open: number }) {
  const w = useWallet();
  const mine = useMine();
  const { t } = useT();
  const name = w.profile?.name;
  return (
    <div>
      <p className="hello">
        {w.address ? <>{name ? t("Hi {name}, your place in the guild:", { name }) : t("Hi there, your place in the guild:")} <b>{t(rankOf(mine?.wins.length ?? 0))}</b>{!name && <> · <Link href="/welcome" className="inline-link">{t("Finish setting up")}</Link></>}</> : <>{t("Every prize here is sealed in escrow before anyone starts.")}</>}
      </p>
      <h1>{open === 1 ? t("One bounty is waiting in the guild today.") : t("{n} bounties are waiting in the guild today.", { n: open })}</h1>
    </div>
  );
}

/** The balance stack: pending prizes, XLM, and what you have earned, on the lime card. */
export function BalanceStack() {
  const w = useWallet();
  const mine = useMine();
  const { t, lang } = useT();
  if (!w.address) {
    return (
      <div className="purse purse-empty">
        <div className="purse-main">
          <span className="purse-label">{t("Your purse")} <Mark size={24} /></span>
          <b className="purse-big">0<small>{money(0, lang).slice(1)} USDC</small></b>
          <span>{t("Sign in to see what you hold and what you have won.")}</span>
          <button type="button" className="btn btn-ink btn-sm" onClick={w.openSignIn}>{t("Sign in")}</button>
        </div>
      </div>
    );
  }
  const earned = (mine?.wins ?? []).reduce((a, x) => a + x.amount, 0);
  const waiting = (mine?.entries ?? []).filter((e) => e.status === 0 && !e.rejected).length;
  const short = `${w.address.slice(0, 4)}…${w.address.slice(-4)}`;
  const wins = mine ? (mine.wins.length === 1 ? t("{n} win paid by the contract", { n: 1 }) : t("{n} wins paid by the contract", { n: mine.wins.length })) : t("Reading the contract…");
  const cards: PurseCard[] = [
    { key: "earned", label: t("You earned"), amount: money(earned, lang), unit: "USDC", line: wins, tone: "lime" },
    { key: "wallet", label: t("Wallet"), amount: money(w.account?.usdc ?? 0, lang), unit: "USDC", line: t("{amount} XLM for network fees", { amount: money(w.account?.xlm ?? 0, lang) }), tone: "content" },
    { key: "entries", label: t("Entries in play"), amount: String(waiting), unit: waiting === 1 ? t("entry") : t("entries"), line: waiting ? t("Waiting for the sponsor's pick") : t("Enter a bounty to see it here"), tone: "design" },
  ];
  return <PurseStack cards={cards} foot={short} />;
}

type PurseCard = { key: string; label: string; amount: string; unit: string; line: string; tone: "lime" | "content" | "design" };

/** Three cards in a stack. Tap a card behind to bring it forward; tap the front one to send it to the back. */
function PurseStack({ cards, foot }: { cards: PurseCard[]; foot: string }) {
  const { t } = useT();
  const [order, setOrder] = useState(() => cards.map((_, i) => i));
  const [flip, setFlip] = useState(0);
  const bring = (i: number) => {
    setOrder((o) => (o[0] === i ? [...o.slice(1), i] : [i, ...o.filter((x) => x !== i)]));
    setFlip((f) => f + 1);
  };
  return (
    <div className="purse purse-stack">
      {cards.map((c, i) => {
        const depth = order.indexOf(i);
        // Split off the two decimals whatever the separator: "1,234.50" and "1.234,50" alike.
        const m = c.amount.match(/^(.*)([.,])(\d{2})$/);
        const [whole, sep, cents] = m ? [m[1], m[2], m[3]] : [c.amount, "", undefined];
        return (
          <button type="button" key={c.key} className={`pcard pcard-${c.tone} pcard-d${depth}`} onClick={() => bring(i)}
            aria-label={depth === 0 ? t("{label}: {amount} {unit}. Show the next card", { label: c.label, amount: c.amount, unit: c.unit }) : t("Show {label}", { label: c.label })}>
            <span key={depth === 0 ? flip : undefined} className={depth === 0 ? "pcard-in" : undefined}>
              <span className="purse-label">{c.label} {depth === 0 ? <Mark size={24} /> : <span className="pcard-peek">{c.amount} {c.unit}</span>}</span>
              <b className="purse-big">{whole}{cents !== undefined ? <small>{sep}{cents} {c.unit}</small> : <small> {c.unit}</small>}</b>
              <span>{c.line}</span>
            </span>
            <span className="purse-foot"><span className="mono">{foot}</span><span>{t("Stellar testnet")}</span></span>
          </button>
        );
      })}
      <span className="pcard-dots" aria-hidden>{cards.map((c, i) => <span key={c.key} className={order[0] === i ? "on" : undefined} />)}</span>
    </div>
  );
}

/** Your open entries and bounties you funded, each with a five-step progress bar. */
export function InProgress() {
  const w = useWallet();
  const mine = useMine();
  const { t, f } = useT();
  if (!w.address || !mine) return null;
  const now = Date.now() / 1000;
  const items = [
    ...mine.entries.filter((e) => e.status === 0).map((e) => ({
      id: e.id, title: e.title, who: t("You entered"),
      badge: e.rejected ? t("Marked as spam") : e.deadline < now ? t("Awaiting results") : t("Entry in"),
      tone: e.rejected ? "bad" : e.deadline < now ? "wait" : "ok",
      step: e.deadline < now ? 4 : 2, left: e.deadline < now ? t("Sponsor is judging") : t("You can still update it"),
    })),
    ...mine.posted.filter((p) => p.status === 0).map((p) => ({
      id: p.id, title: p.title, who: t("You funded"), badge: p.submissions === 1 ? t("{n} entry", { n: 1 }) : t("{n} entries", { n: p.submissions }), tone: "ok", step: 3, left: t("{amount} USDC sealed", { amount: f.usd(p.total) }),
    })),
  ].slice(0, 4);
  if (!items.length) return null;
  return (
    <section className="tile" aria-labelledby="wip">
      <div className="tile-head"><h2 id="wip">{t("Your work in progress")}</h2><Link href="/me" className="tile-link">{t("See all")}</Link></div>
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
