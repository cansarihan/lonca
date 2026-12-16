"use client";
import Link from "next/link";
import { useState } from "react";

export type Card = { id: number; kind: string; due: string; title: string; reward: string; people: string };
const TABS = ["All", "Content", "Design", "Code", "Bug bounty"];

/** Open bounties as cut-out tickets, filtered by branch without leaving the page. */
export function LandingBounties({ cards }: { cards: Card[] }) {
  const [tab, setTab] = useState("All");
  const shown = cards.filter((c) => tab === "All" || c.kind === tab).slice(0, 6);
  return (
    <>
      <div className="l-head">
        <h2>Open bounties</h2>
        <div className="l-tabs" role="group" aria-label="Filter by branch">
          {TABS.map((t) => <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="l-empty">Nothing open in this branch right now. <Link href="/new">Post the first one.</Link></p>
      ) : (
        <div className="l-cards">
          {shown.map((c) => (
            <Link key={c.id} href={`/b/${c.id}`} className="l-card">
              <span className="l-card-top"><span className="l-chip">{c.kind}</span><span>{c.due}</span></span>
              <h3>{c.title}</h3>
              <span className="l-card-foot"><span><small>Locked prize</small><b>{c.reward}</b></span><span>{c.people}</span></span>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
