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

/** An account's money movements from Horizon. Without `address`, the signed-in account's. */
export function Transfers({ address }: { address?: string } = {}) {
  const w = useWallet();
  const who = address ?? w.address;
  const own = !address || address === w.address;
  const [list, setList] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<(typeof FILTERS)[number]["key"]>("all");

  useEffect(() => {
    if (!who) return;
    setList(null); setError(null);
    fetch(`/api/transfers?address=${who}`).then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setList(d.transfers)))
      .catch(() => setError("Couldn't load the transfers. Try again in a moment."));
  }, [who]);

  if (!who) return null;
  const shown = (list ?? []).filter((t) =>
    f === "all" ? true : f === "lonca" ? /Prize|bond|Bond/.test(t.label) : t.dir === f);
  const sum = (d: "in" | "out") => (list ?? []).filter((t) => t.dir === d && t.asset === "USDC").reduce((a, t) => a + t.amount, 0);

  return (
    <section className="transfers">
      <dl className="app-stats me-stats">
        <div><dt>USDC in</dt><dd>{fmt(sum("in"))} <span>USDC</span></dd></div>
        <div><dt>USDC out</dt><dd>{fmt(sum("out"))} <span>USDC</span></dd></div>
        {own ? <div><dt>Balance now</dt><dd>{fmt(w.account?.usdc ?? 0)} <span>USDC</span></dd></div>
          : <div><dt>Transfers</dt><dd>{list?.length ?? "…"}</dd></div>}
      </dl>

      <div className="seg" role="tablist" aria-label="Filter transfers">
        {FILTERS.map((x) => (
          <button key={x.key} role="tab" aria-selected={f === x.key} onClick={() => setF(x.key)}>{x.label}</button>
        ))}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!list && !error && <p className="muted">Reading the history from the network…</p>}
      {list && !shown.length && (
        <p className="muted empty-note">{list.length ? "Nothing here with this filter." : own ? <>No transfers yet. <Link className="inline-link" href="/app">Enter a bounty</Link> or <Link className="inline-link" href="/new">post one</Link>.</> : "No transfers yet."}</p>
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
