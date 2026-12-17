"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

type Tx = {
  at: string; tx: string; dir: "in" | "out" | "swap"; label: string; amount: number; asset: string;
  paid?: { amount: number; asset: string }; bounty?: { id: number; title: string };
};
const FILTERS = ["all", "in", "out", "lonca"] as const;

/** The fixed labels /api/transfers gives each movement, in the visitor's language. */
function txLabel(t: T, label: string): string {
  const test = /^Test (\S+) from Lonca$/.exec(label);
  if (test) return t("Test {asset} from Lonca", { asset: test[1] });
  const swap = /^Swapped (\S+) on the Stellar DEX$/.exec(label);
  if (swap) return t("Swapped {asset} on the Stellar DEX", { asset: swap[1] });
  const fixed: Record<string, string> = {
    "Testnet XLM from friendbot": t("Testnet XLM from friendbot"),
    "Account opened by Lonca": t("Account opened by Lonca"),
    "Account opened": t("Account opened"),
    "Sent to Lonca": t("Sent to Lonca"),
    "Received": t("Received"),
    "Sent": t("Sent"),
    "Prize locked in escrow": t("Prize locked in escrow"),
    "Prize paid": t("Prize paid"),
    "Entry bond": t("Entry bond"),
    "Bond returned": t("Bond returned"),
    "Received from a contract": t("Received from a contract"),
    "Paid to a contract": t("Paid to a contract"),
  };
  return fixed[label] ?? label;
}

/** An account's money movements from Horizon. Without `address`, the signed-in account's. */
export function Transfers({ address }: { address?: string } = {}) {
  const w = useWallet();
  const { t, f: fm } = useT();
  const filterLabel = { all: t("All"), in: t("Money in"), out: t("Money out"), lonca: t("Prizes and bonds") };
  const when = (s: string) => fm.date(Date.parse(s) / 1000, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  // Amounts under 1 (fees, dust) keep full precision so they don't read as 0.
  const amt = (n: number) => (n < 1 ? fm.exact(n) ?? fm.usd(n) : fm.usd(n));
  const who = address ?? w.address;
  const own = !address || address === w.address;
  const [list, setList] = useState<Tx[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<(typeof FILTERS)[number]>("all");

  useEffect(() => {
    if (!who) return;
    setList(null); setError(null);
    fetch(`/api/transfers?address=${who}`).then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setList(d.transfers)))
      .catch(() => setError(t("Couldn't load the transfers. Try again in a moment.")));
  }, [who]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!who) return null;
  const shown = (list ?? []).filter((x) =>
    f === "all" ? true : f === "lonca" ? /Prize|bond|Bond/.test(x.label) : x.dir === f);
  const sum = (d: "in" | "out") => (list ?? []).filter((x) => x.dir === d && x.asset === "USDC").reduce((a, x) => a + x.amount, 0);

  return (
    <section className="transfers">
      <dl className="app-stats me-stats">
        <div><dt>{t("USDC in")}</dt><dd title={fm.exact(sum("in"))}>{fm.usd(sum("in"))} <span>USDC</span></dd></div>
        <div><dt>{t("USDC out")}</dt><dd title={fm.exact(sum("out"))}>{fm.usd(sum("out"))} <span>USDC</span></dd></div>
        {own ? <div><dt>{t("Balance now")}</dt><dd title={fm.exact(w.account?.usdc ?? 0)}>{fm.usd(w.account?.usdc ?? 0)} <span>USDC</span></dd></div>
          : <div><dt>{t("Transfers")}</dt><dd>{list?.length ?? "…"}</dd></div>}
      </dl>

      <div className="seg" role="tablist" aria-label={t("Filter transfers")}>
        {FILTERS.map((k) => (
          <button key={k} role="tab" aria-selected={f === k} onClick={() => setF(k)}>{filterLabel[k]}</button>
        ))}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {!list && !error && <p className="muted">{t("Reading the history from the network…")}</p>}
      {list && !shown.length && (
        <p className="muted empty-note">{list.length ? t("Nothing here with this filter.") : own ? <>{t("No transfers yet.")} <Link className="inline-link" href="/app">{t("Enter a bounty")}</Link> {t("or")} <Link className="inline-link" href="/new">{t("post one")}</Link>.</> : t("No transfers yet.")}</p>
      )}

      {!!shown.length && (
        <ol className="tx-list">
          {shown.map((x, i) => (
            <li key={x.tx + i} className={`tx tx-${x.dir}`}>
              <span className="tx-icon" aria-hidden>{x.dir === "in" ? "↓" : x.dir === "out" ? "↑" : "⇄"}</span>
              <div className="tx-what">
                <strong>{txLabel(t, x.label)}</strong>
                <span className="muted">
                  {x.bounty ? <Link href={`/b/${x.bounty.id}`}>{x.bounty.title}</Link> : x.paid ? t("Paid {n} {asset}", { n: amt(x.paid.amount), asset: x.paid.asset }) : null}
                  {(x.bounty || x.paid) && " · "}{when(x.at)}
                </span>
              </div>
              <span className="tx-amt" title={fm.exact(x.amount)}>{x.dir === "out" ? "−" : "+"}{amt(x.amount)} <small>{x.asset}</small></span>
              <a className="tx-link" href={`https://stellar.expert/explorer/testnet/tx/${x.tx}`} target="_blank" rel="noreferrer" aria-label={t("Open the transaction on stellar.expert")}>{t("View")}</a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
