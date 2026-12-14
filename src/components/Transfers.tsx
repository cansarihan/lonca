"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useWallet } from "./wallet";

type T = {
  at: string; tx: string; dir: "in" | "out" | "swap"; label: string; amount: number; asset: string;
  paid?: { amount: number; asset: string }; bounty?: { id: number; title: string };
};
const FILTERS = [
  { key: "all", label: "All" },
  { key: "in", label: "Money in" },
  { key: "out", label: "Money out" },
  { key: "lonca", label: "Prizes and bonds" },
] as const;

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 4 : 2 });
const when = (s: string) => new Date(s).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Transfers() {
  const w = useWallet();
  const [list, setList] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<(typeof FILTERS)[number]["key"]>("all");

  useEffect(() => {
    if (!w.address) return;
    setList(null); setError(null);
    fetch(`/api/transfers?address=${w.address}`).then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setList(d.transfers)))
      .catch(() => setError("Couldn't load your transfers. Try again in a moment."));
  }, [w.address]);

  if (!w.address) return null;
  const shown = (list ?? []).filter((t) =>
    f === "all" ? true : f === "lonca" ? /Prize|bond|Bond/.test(t.label) : t.dir === f);
  const sum = (d: "in" | "out") => (list ?? []).filter((t) => t.dir === d && t.asset === "USDC").reduce((a, t) => a + t.amount, 0);

  return (
    <section className="transfers">
      <dl className="app-stats me-stats">
        <div><dt>USDC in</dt><dd>{fmt(sum("in"))} <span>USDC</span></dd></div>
        <div><dt>USDC out</dt><dd>{fmt(sum("out"))} <span>USDC</span></dd></div>
        <div><dt>Balance now</dt><dd>{fmt(w.account?.usdc ?? 0)} <span>USDC</span></dd></div>
      </dl>

      <div className="seg" role="tablist" aria-label="Filter transfers">
        {FILTERS.map((x) => (
          <button key={x.key} role="tab" aria-selected={f === x.key} onClick={() => setF(x.key)}>{x.label}</button>
        ))}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!list && !error && <p className="muted">Reading your history from the network…</p>}
      {list && !shown.length && (
        <p className="muted empty-note">{list.length ? "Nothing here with this filter." : <>No transfers yet. <Link className="inline-link" href="/app">Enter a bounty</Link> or <Link className="inline-link" href="/new">post one</Link>.</>}</p>
      )}

      {!!shown.length && (
        <ol className="tx-list">
          {shown.map((t, i) => (
            <li key={t.tx + i} className={`tx tx-${t.dir}`}>
              <span className="tx-icon" aria-hidden>{t.dir === "in" ? "↓" : t.dir === "out" ? "↑" : "⇄"}</span>
              <div className="tx-what">
                <strong>{t.label}</strong>
                <span className="muted">
                  {t.bounty ? <Link href={`/b/${t.bounty.id}`}>{t.bounty.title}</Link> : t.paid ? `Paid ${fmt(t.paid.amount)} ${t.paid.asset}` : null}
                  {(t.bounty || t.paid) && " · "}{when(t.at)}
                </span>
              </div>
              <span className="tx-amt">{t.dir === "out" ? "−" : "+"}{fmt(t.amount)} <small>{t.asset}</small></span>
              <a className="tx-link" href={`https://stellar.expert/explorer/testnet/tx/${t.tx}`} target="_blank" rel="noreferrer" aria-label="Open the transaction on stellar.expert">View</a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
