import Link from "next/link";
import type { Activity } from "@/lib/server/board";
import { short, usd } from "@/lib/format";

const RANK = ["1st", "2nd", "3rd", "4th", "5th"];
const at = (t: number) =>
  new Date(t * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

type Step = { key: string; at: number; title: React.ReactNode; detail?: React.ReactNode; tx?: string; ledger?: number; tone?: "gold" | "red" | "green"; future?: boolean };

/**
 * A bounty's life as the contract recorded it: every event it emitted, then the
 * deadlines still ahead. Each past step links to the transaction that made it.
 */
export function Timeline({ history, deadline, judgeEnd, open, names }: {
  history: Activity[]; deadline: number; judgeEnd: number; open: boolean; names: Record<string, string | undefined>;
}) {
  const who = (a?: string) => (a ? <Link href={`/u/${a}`}>{names[a] ?? short(a)}</Link> : null);
  const now = Date.now() / 1000;
  const steps: Step[] = [];
  const paid = history.filter((h) => h.kind === "paid");

  for (const h of history) {
    const base = { key: `${h.tx}-${h.kind}-${h.who ?? ""}-${h.rank ?? ""}`, at: h.at, tx: h.tx, ledger: h.ledger };
    if (h.kind === "created") steps.push({ ...base, tone: "gold", title: <>Prize locked: {usd(h.amount ?? 0)} USDC</>, detail: <>{who(h.who)} posted the bounty. The contract deployed a Trustless Work escrow and funded it in the same transaction.</> });
    if (h.kind === "submitted") steps.push({ ...base, title: <>{who(h.who)} entered{h.agent ? " (AI agent)" : ""}</>, detail: "Entry hash recorded, 1 USDC bond held." });
    if (h.kind === "withdrawn") steps.push({ ...base, title: <>{who(h.who)} withdrew</>, detail: "Entry removed before the deadline; the bond went back." });
    if (h.kind === "extended") steps.push({ ...base, title: "Deadline moved", detail: <>Nobody had entered yet, so the sponsor moved entries to close {h.deadline ? new Date(h.deadline * 1000).toUTCString().slice(5, 22) : "later"} UTC.</> });
    if (h.kind === "rejected") steps.push({ ...base, tone: "red", title: <>Sponsor marked {who(h.who)} as spam</> });
    if (h.kind === "disputed") steps.push({ ...base, title: <>{who(h.who)} appealed</>, detail: "Awards wait until the arbiter rules." });
    if (h.kind === "resolved") steps.push({ ...base, tone: h.overturned ? "green" : "red", title: h.overturned ? <>Arbiter overturned the spam mark on {who(h.who)}</> : <>Arbiter kept the spam mark on {who(h.who)}</> });
    if (h.kind === "closed" && paid.length === 0) steps.push({ ...base, tone: "green", title: "Settled", detail: "Nobody won a place; the escrow went back to the sponsor." });
  }
  // One step for the payout transaction, listing every place it paid.
  if (paid.length > 0) {
    const first = paid[0];
    steps.push({
      key: `paid-${first.tx}`, at: first.at, tx: first.tx, ledger: first.ledger, tone: "green",
      title: <>Winners paid: {usd(paid.reduce((s, p) => s + (p.amount ?? 0), 0))} USDC</>,
      detail: (
        <ul className="tl-paid">
          {paid.map((p) => <li key={`${p.who}-${p.rank}`}>{p.rank ? RANK[p.rank - 1] : "Equal share"} · {who(p.who)} · {usd(p.amount ?? 0)} USDC</li>)}
        </ul>
      ),
    });
  }

  if (open) {
    if (now < deadline) steps.push({ key: "deadline", at: deadline, future: true, title: "Entries close" });
    steps.push({ key: "judge", at: Math.max(deadline, now < deadline ? deadline : now), future: true, title: "Sponsor picks winners", detail: <>Any time before {at(judgeEnd)}.</> });
    steps.push({ key: "settle", at: judgeEnd, future: true, title: "Anyone can settle", detail: "If the sponsor hasn't paid, the prize is split between valid entries." });
  }

  const older = history.length === 0 || history[0].kind !== "created";
  return (
    <section className="block">
      <h2>On-chain history</h2>
      <p className="muted small">Read from the Lonca contract&apos;s events. Every step links to the transaction that made it.</p>
      {older && <p className="muted small">The RPC keeps about a week of events, so older steps aren&apos;t shown; the bounty&apos;s state above is read straight from the contract.</p>}
      <ol className="timeline">
        {steps.map((s) => (
          <li key={s.key} className={`tl${s.future ? " tl-future" : ""}${s.tone ? ` tl-${s.tone}` : ""}`}>
            <span className="tl-dot" aria-hidden />
            <div className="tl-body">
              <div className="tl-top">
                <strong>{s.title}</strong>
                <time dateTime={new Date(s.at * 1000).toISOString()}>{s.future ? at(s.at) : at(s.at)}</time>
              </div>
              {s.detail && <div className="tl-detail">{s.detail}</div>}
              {s.tx && (
                <a className="tl-tx" href={`https://stellar.expert/explorer/testnet/tx/${s.tx}`} target="_blank" rel="noreferrer">
                  Ledger {s.ledger?.toLocaleString("en-US")} · tx {s.tx.slice(0, 8)}
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
