"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, useWallet } from "./wallet";
import { GhostRows } from "./Ghost";
import { MILESTONES, type GrantProgram } from "@/lib/grants";

type App = {
  id: string; program: string; applicant: string; project: string; plan: string; link: string; at: number;
  status: "received" | "shortlisted" | "approved" | "declined";
  paid?: { milestone: number; amount: number; tx: string; at: number }[];
};
const STATUS = { received: "Received", shortlisted: "Shortlisted", approved: "Approved", declined: "Declined" };
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/**
 * The reviewers' desk: every application, its status, and its milestone payments. A milestone is
 * a USDC payment the reviewer signs from their own account; the server checks it on Horizon.
 */
export function GrantReview() {
  const w = useWallet();
  const [state, setState] = useState<{ reviewer: boolean; applications: App[]; programs?: GrantProgram[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const GRANTS = state?.programs ?? [];
  const maxUsdc = (slug: string) => Number((GRANTS.find((g) => g.slug === slug)?.max ?? "").replace(/[^\d]/g, "")) || 0;
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!w.address) { setState(null); return; }
    api<{ reviewer: boolean; applications: App[]; programs?: GrantProgram[] }>(`/api/grants/review?address=${w.address}`).then(setState).catch(() => setState({ reviewer: false, applications: [] }));
  }, [w.address]);
  useEffect(load, [load]);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setError(null);
    try { await fn(); load(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  };
  const setStatus = (a: App, status: App["status"]) => act(`${a.id}:${status}`, async () => {
    await w.signedPost("/api/grants/review", { review: { id: a.id, status } });
  });
  const pay = (a: App, milestone: number) => act(`${a.id}:pay${milestone}`, async () => {
    const usdc = maxUsdc(a.program);
    const amount = Math.round(usdc * MILESTONES[milestone].share) / 100;
    if (!amount) throw new Error("This program pays in XLM; record its payments from your wallet for now.");
    const tx = await w.run({ kind: "withdraw", to: a.applicant, amount, memo: `grant ${a.id} m${milestone + 1}` });
    await w.signedPost("/api/grants/review", { review: { id: a.id, paid: { milestone, tx } } });
  });

  if (!w.address) return <div className="review-gate"><p>Sign in with a reviewer account to see the applications.</p><button className="btn btn-gold" onClick={w.openSignIn}>Sign in</button></div>;
  if (!state) return <GhostRows n={3} />;
  if (!state.reviewer) return <div className="review-gate"><p>This account isn&apos;t a grant reviewer. Reviewers are set on the server, in <code>GRANT_REVIEWERS</code>.</p><Link className="btn btn-line" href="/grants">Back to grants</Link></div>;

  const groups = (["received", "shortlisted", "approved", "declined"] as const).map((s) => [s, state.applications.filter((a) => a.status === s)] as const);
  return (
    <div className="review">
      <dl className="app-stats">
        {groups.map(([s, list]) => <div key={s}><dt>{STATUS[s]}</dt><dd>{list.length}</dd></div>)}
      </dl>
      {error && <p className="form-error" role="alert">{error}</p>}
      {state.applications.length === 0 && <GhostRows n={3} note="No applications yet. They land here as builders apply." />}
      {groups.filter(([, l]) => l.length).map(([s, list]) => (
        <section key={s} className="block">
          <h2>{STATUS[s]}</h2>
          <ul className="review-list">
            {list.map((a) => {
              const program = GRANTS.find((g) => g.slug === a.program);
              const paid = new Map((a.paid ?? []).map((p) => [p.milestone, p]));
              return (
                <li key={a.id} className="review-card">
                  <div className="review-top">
                    <div><b>{a.project}</b><small>{program?.title} · up to {program?.max} · <Link href={`/u/${a.applicant}`}>{short(a.applicant)}</Link> · {new Date(a.at * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</small></div>
                    <span className={`gstat gstat-${a.status}`}>{STATUS[a.status]}</span>
                  </div>
                  <p className="review-plan">{a.plan}</p>
                  <a className="inline-link" href={a.link} target="_blank" rel="noreferrer nofollow">{new URL(a.link).hostname} ↗</a>
                  {a.status === "approved" && (
                    <ol className="review-ms">
                      {MILESTONES.map((m, i) => {
                        const p = paid.get(i);
                        const usdc = maxUsdc(a.program);
                        return (
                          <li key={m.label} className={p ? "done" : undefined}>
                            <span>{m.label}<small>{m.share}%{usdc ? ` · ${Math.round(usdc * m.share) / 100} USDC` : ""}</small></span>
                            {p ? <a href={`https://stellar.expert/explorer/testnet/tx/${p.tx}`} target="_blank" rel="noreferrer">Paid {p.amount} USDC ↗</a>
                              : <button className="btn btn-gold btn-sm" disabled={!!busy || (i > 0 && !paid.has(i - 1))} onClick={() => pay(a, i)}>{busy === `${a.id}:pay${i}` ? "Paying…" : "Pay this milestone"}</button>}
                          </li>
                        );
                      })}
                    </ol>
                  )}
                  {!(a.paid ?? []).length && (
                    <div className="review-actions">
                      {a.status !== "shortlisted" && a.status !== "approved" && <button className="btn btn-line btn-sm" disabled={!!busy} onClick={() => setStatus(a, "shortlisted")}>Shortlist</button>}
                      {a.status !== "approved" && <button className="btn btn-gold btn-sm" disabled={!!busy} onClick={() => setStatus(a, "approved")}>Approve</button>}
                      {a.status !== "declined" && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => setStatus(a, "declined")}>Decline</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
