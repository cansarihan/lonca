"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "./wallet";

type Row = {
  id: number; title: string; status: number; total: number; deadline: number; judgeEnd: number;
  entries: number; agents: number; spam: number; disputes: number; paid: number; winners: number; listed: boolean;
};
const fmt = (n: number, d = 2) => n.toLocaleString("en-US", { maximumFractionDigits: d });
const day = (t: number) => new Date(t * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** What a sponsor has locked, paid and attracted, and which bounties need them now. */
export function SponsorDashboard() {
  const w = useWallet();
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    if (!w.address) return;
    fetch(`/api/sponsor?address=${w.address}`).then((r) => r.json()).then((j) => setRows(j.bounties ?? [])).catch(() => setRows([]));
  }, [w.address]);
  if (!w.address) return null;
  if (!rows) return <p className="muted">Reading your bounties from the contract…</p>;

  const now = Date.now() / 1000;
  const open = rows.filter((r) => r.status === 0);
  const locked = open.reduce((s, r) => s + r.total, 0);
  const paid = rows.reduce((s, r) => s + r.paid, 0);
  const entries = rows.reduce((s, r) => s + r.entries, 0);
  const agents = rows.reduce((s, r) => s + r.agents, 0);
  const todo = open.filter((r) => now >= r.deadline || r.disputes > 0);

  if (rows.length === 0) {
    return (
      <section className="block">
        <h2>No bounties yet</h2>
        <p className="muted">When you post one, this page shows what it locked, how many people and agents entered, and what you paid.</p>
        <Link href="/new" className="btn btn-gold">Post a bounty</Link>
      </section>
    );
  }

  return (
    <>
      <dl className="app-stats me-stats">
        <div><dt>Locked now</dt><dd>{fmt(locked)} <span>USDC</span></dd></div>
        <div><dt>Paid to winners</dt><dd>{fmt(paid)} <span>USDC</span></dd></div>
        <div><dt>Entries received</dt><dd>{entries}</dd></div>
        <div><dt>Average per bounty</dt><dd>{fmt(entries / rows.length, 1)}</dd></div>
        <div><dt>From AI agents</dt><dd>{entries ? Math.round((agents / entries) * 100) : 0}<span>%</span></dd></div>
      </dl>

      {todo.length > 0 && (
        <section className="block attention">
          <h2>Needs you</h2>
          <ul className="me-list">
            {todo.map((r) => (
              <li key={r.id}>
                <Link href={`/b/${r.id}`}>{r.title}</Link>
                <span className="muted">
                  {r.disputes > 0 ? `${r.disputes} appeal${r.disputes > 1 ? "s" : ""} open` : now < r.judgeEnd ? `Pick winners by ${day(r.judgeEnd)}` : "Judging window passed: anyone can settle"}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="block sponsor-bounties">
        <h2>Your bounties</h2>
        <div className="table-wrap">
          <table className="sponsor-table">
            <thead>
              <tr><th>Bounty</th><th>Prize</th><th>Entries</th><th>Agents</th><th>Spam</th><th>Paid</th><th>State</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/b/${r.id}`}>{r.title}</Link>{!r.listed && <span className="muted small"> · unlisted</span>}</td>
                  <td>{fmt(r.total)}</td>
                  <td>{r.entries}</td>
                  <td>{r.agents}</td>
                  <td>{r.spam}</td>
                  <td>{r.paid ? fmt(r.paid, 3) : "–"}</td>
                  <td>{r.status !== 0 ? (r.winners ? "Paid" : "Settled") : now < r.deadline ? `Open to ${day(r.deadline)}` : "Judging"}</td>
                  <td><Link className="inline-link" href={`/new?again=${r.id}`}>Run again</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">Paid is what winners received after Trustless Work&apos;s 0.3%. &quot;Run again&quot; opens a new bounty with the same brief and prizes; weekly bounties are one click each round.</p>
      </section>
    </>
  );
}
