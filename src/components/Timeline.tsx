import Link from "next/link";
import type { Activity } from "@/lib/server/board";
import { short } from "@/lib/format";
import { placeT } from "@/lib/placeT";
import { i18n } from "@/lib/server/lang";

type Step = { key: string; at: number; title: React.ReactNode; detail?: React.ReactNode; tx?: string; ledger?: number; tone?: "gold" | "red" | "green"; future?: boolean };

/**
 * A bounty's life as the contract recorded it: every event it emitted, then the
 * deadlines still ahead. Each past step links to the transaction that made it.
 */
export async function Timeline({ history, deadline, judgeEnd, open, names }: {
  history: Activity[]; deadline: number; judgeEnd: number; open: boolean; names: Record<string, string | undefined>;
}) {
  const { t, f } = await i18n();
  const usd = f.usd;
  const at = (x: number) => f.date(x, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  const who = (a?: string) => (a ? <Link href={`/u/${a}`}>{names[a] ?? short(a)}</Link> : null);
  const now = Date.now() / 1000;
  const steps: Step[] = [];
  const paid = history.filter((h) => h.kind === "paid");

  for (const h of history) {
    const base = { key: `${h.tx}-${h.kind}-${h.who ?? ""}-${h.rank ?? ""}`, at: h.at, tx: h.tx, ledger: h.ledger };
    if (h.kind === "created") steps.push({ ...base, tone: "gold", title: <>{t("Prize locked: {amount} USDC", { amount: usd(h.amount ?? 0) })}</>, detail: <>{who(h.who)} {t("posted the bounty. The contract deployed a Trustless Work escrow and funded it in the same transaction.")}</> });
    if (h.kind === "submitted") steps.push({ ...base, title: <>{who(h.who)} {h.agent ? t("entered (AI agent)") : t("entered")}</>, detail: t("Entry hash recorded, 1 USDC bond held.") });
    if (h.kind === "withdrawn") steps.push({ ...base, title: <>{who(h.who)} {t("withdrew")}</>, detail: t("Entry removed before the deadline; the bond went back.") });
    if (h.kind === "extended") steps.push({ ...base, title: t("Deadline moved"), detail: h.deadline ? t("Nobody had entered yet, so the sponsor moved entries to close {time}.", { time: at(h.deadline) }) : t("Nobody had entered yet, so the sponsor gave entries more time.") });
    if (h.kind === "rejected") steps.push({ ...base, tone: "red", title: <>{t("Sponsor marked as spam:")} {who(h.who)}</> });
    if (h.kind === "disputed") steps.push({ ...base, title: <>{who(h.who)} {t("appealed")}</>, detail: t("Awards wait until the arbiter rules.") });
    if (h.kind === "resolved") steps.push({ ...base, tone: h.overturned ? "green" : "red", title: h.overturned ? <>{t("Arbiter overturned the spam mark:")} {who(h.who)}</> : <>{t("Arbiter kept the spam mark:")} {who(h.who)}</> });
    if (h.kind === "closed" && paid.length === 0) steps.push({ ...base, tone: "green", title: t("Settled"), detail: t("Nobody won a place; the escrow went back to the sponsor.") });
  }
  // One step for the payout transaction, listing every place it paid.
  if (paid.length > 0) {
    const first = paid[0];
    steps.push({
      key: `paid-${first.tx}`, at: first.at, tx: first.tx, ledger: first.ledger, tone: "green",
      title: <>{t("Winners paid: {amount} USDC", { amount: usd(paid.reduce((s, p) => s + (p.amount ?? 0), 0)) })}</>,
      detail: (
        <ul className="tl-paid">
          {paid.map((p) => <li key={`${p.who}-${p.rank}`}>{p.rank ? placeT(t, p.rank - 1, false) : t("Equal share")} · {who(p.who)} · {usd(p.amount ?? 0)} USDC</li>)}
        </ul>
      ),
    });
  }

  if (open) {
    if (now < deadline) steps.push({ key: "deadline", at: deadline, future: true, title: t("Entries close") });
    steps.push({ key: "judge", at: Math.max(deadline, now < deadline ? deadline : now), future: true, title: t("Sponsor picks winners"), detail: t("Any time before {time}.", { time: at(judgeEnd) }) });
    steps.push({ key: "settle", at: judgeEnd, future: true, title: t("Anyone can settle"), detail: t("If the sponsor hasn't paid, the prize is split between valid entries.") });
  }

  const older = history.length === 0 || history[0].kind !== "created";
  return (
    <section className="block">
      <h2>{t("On-chain history")}</h2>
      <p className="muted small">{t("Contract events, each linked to its transaction.")}</p>
      {older && <p className="muted small" title={t("The RPC keeps about a week of events; the bounty's state is read straight from the contract.")}>{t("Older steps aren't shown.")}</p>}
      <ol className="timeline">
        {steps.map((s) => (
          <li key={s.key} className={`tl${s.future ? " tl-future" : ""}${s.tone ? ` tl-${s.tone}` : ""}`}>
            <span className="tl-dot" aria-hidden />
            <div className="tl-body">
              <div className="tl-top">
                <strong>{s.title}</strong>
                <time dateTime={new Date(s.at * 1000).toISOString()}>{at(s.at)}</time>
              </div>
              {s.detail && <div className="tl-detail">{s.detail}</div>}
              {s.tx && (
                <a className="tl-tx" href={`https://stellar.expert/explorer/testnet/tx/${s.tx}`} target="_blank" rel="noreferrer">
                  {t("Ledger {n}", { n: s.ledger !== undefined ? f.num(s.ledger) : "" })} · tx {s.tx.slice(0, 8)}
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
