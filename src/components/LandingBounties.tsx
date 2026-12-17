"use client";
import Link from "next/link";
import { useState } from "react";
import { useT } from "./LangProvider";

export type Card = { id: number; kind: string; due: string; title: string; reward: string; people: string };
const KINDS = ["All", "Content", "Design", "Code", "Bug bounty"];
type T = { title: string; tabs: string[]; empty: string; emptyCta: string; prize: string };

/** Open bounties as cut-out tickets, filtered by branch without leaving the page. */
export function LandingBounties({ cards, t: text }: { cards: Card[]; t: T }) {
  const { t } = useT();
  const [tab, setTab] = useState(0);
  const shown = cards.filter((c) => tab === 0 || c.kind === KINDS[tab]).slice(0, 6);
  return (
    <>
      <div className="l-head">
        <h2>{text.title}</h2>
        <div className="l-tabs" role="group" aria-label={t("Filter by branch")}>
          {text.tabs.map((label, i) => <button key={label} type="button" aria-pressed={i === tab} onClick={() => setTab(i)}>{label}</button>)}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="l-empty">{text.empty} <Link href="/new">{text.emptyCta}</Link></p>
      ) : (
        <div className="l-cards">
          {shown.map((c) => (
            <Link key={c.id} href={`/b/${c.id}`} className="l-card">
              <span className="l-card-top"><span className="l-chip">{text.tabs[KINDS.indexOf(c.kind)] ?? c.kind}</span><span>{c.due}</span></span>
              <h3>{c.title}</h3>
              <span className="l-card-foot"><span><small>{text.prize}</small><b>{c.reward}</b></span><span>{c.people}</span></span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
