"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "./wallet";
import { GhostRows } from "./Ghost";
import { useT } from "./LangProvider";

type Row = {
  id: number; title: string; status: number; total: number; deadline: number; judgeEnd: number;
  entries: number; agents: number; spam: number; disputes: number; paid: number; winners: number; listed: boolean;
};

/** What a sponsor has locked, paid and attracted, and which bounties need them now. */
export function SponsorDashboard() {
  const w = useWallet();
  const { t, f } = useT();
  const day = (at: number) => f.date(at);
  const [rows, setRows] = useState<Row[] | null>(null);
  useEffect(() => {
    if (!w.address) return;
    fetch(`/api/sponsor?address=${w.address}`).then((r) => r.json()).then((j) => setRows(j.bounties ?? [])).catch(() => setRows([]));
  }, [w.address]);
  if (!w.address) return null;
  if (!rows) return <div className="sponsor-loading" role="status" aria-busy="true"><span className="sr">{t("Reading your bounties from the contract…")}</span><GhostRows n={3} big /></div>;

  const now = Date.now() / 1000;
  const open = rows.filter((r) => r.status === 0);
  const locked = open.reduce((s, r) => s + r.total, 0);
  const paid = rows.reduce((s, r) => s + r.paid, 0);
  const entries = rows.reduce((s, r) => s + r.entries, 0);
  const agents = rows.reduce((s, r) => s + r.agents, 0);
  const todo = open.filter((r) => now >= r.deadline || r.disputes > 0);

  if (rows.length === 0) {
    return (
      <section className="me-empty sponsor-empty">
        <img src="/mascot/still.png" alt="" width={70} height={100} />
        <h2>{t("No bounties yet")}</h2>
        <p className="muted">{t("When you post one, this page shows what it locked, how many people and agents entered, and what you paid.")}</p>
        <div className="err-actions">
          <Link href="/new" className="btn btn-gold">{t("Post your first bounty")}</Link>
          <Link href="/sponsor" className="inline-link sponsor-how">{t("How sponsoring works")} →</Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <dl className="app-stats me-stats">
        <div><dt>{t("Locked now")}</dt><dd title={f.exact(locked)}>{f.usd(locked)} <span>USDC</span></dd></div>
        <div><dt>{t("Paid to winners")}</dt><dd title={f.exact(paid)}>{f.usd(paid)} <span>USDC</span></dd></div>
        <div><dt>{t("Entries received")}</dt><dd>{f.num(entries)}</dd></div>
        <div><dt>{t("Average per bounty")}</dt><dd>{f.num(Math.round((entries / rows.length) * 10) / 10)}</dd></div>
        <div><dt>{t("From AI agents")}</dt><dd>{entries ? Math.round((agents / entries) * 100) : 0}<span>%</span></dd></div>
      </dl>

      {todo.length > 0 && (
        <section className="block attention">
          <h2>{t("Needs you")}</h2>
          <ul className="me-list">
            {todo.map((r) => (
              <li key={r.id}>
                <Link href={`/b/${r.id}`}>{r.title}</Link>
                <span className="muted">
                  {r.disputes > 0 ? (r.disputes === 1 ? t("1 appeal open") : t("{n} appeals open", { n: r.disputes })) : now < r.judgeEnd ? t("Pick winners by {date}", { date: day(r.judgeEnd) }) : t("Judging window passed: anyone can settle")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="block sponsor-bounties">
        <h2>{t("Your bounties")}</h2>
        <div className="table-wrap">
          <table className="sponsor-table">
            <thead>
              <tr><th>{t("Bounty")}</th><th>{t("Prize")}</th><th>{t("Entries")}</th><th>{t("Agents")}</th><th>{t("Spam")}</th><th>{t("Paid")}</th><th>{t("State")}</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/b/${r.id}`}>{r.title}</Link>{!r.listed && <span className="muted small"> · {t("unlisted")}</span>}</td>
                  <td title={f.exact(r.total)}>{f.usd(r.total)}</td>
                  <td>{r.entries}</td>
                  <td>{r.agents}</td>
                  <td>{r.spam}</td>
                  <td title={r.paid ? f.exact(r.paid) : undefined}>{r.paid ? f.usd(r.paid) : "–"}</td>
                  <td>{r.status !== 0 ? (r.winners ? t("Paid") : t("Settled")) : now < r.deadline ? t("Open to {date}", { date: day(r.deadline) }) : t("Judging")}</td>
                  <td><Link className="inline-link" href={`/new?again=${r.id}`}>{t("Run again")}</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">{t("Paid is what winners received after Trustless Work's 0.3%. \"Run again\" opens a new bounty with the same brief and prizes; weekly bounties are one click each round.")}</p>
      </section>
    </>
  );
}
