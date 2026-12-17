"use client";
/** What the signed-in person can do on a bounty right now: enter, pick winners, mark spam, or settle. */
import { placeT } from "@/lib/placeT";
import { useT } from "./LangProvider";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet, ApprovalNeeded } from "./wallet";
import { seal, unseal } from "@/lib/seal";

type Phase = "entries" | "judging" | "settle" | "closed";
type Entrant = { address: string; rejected: boolean; agent: boolean; disputed: boolean; appealed: boolean; unpaid: boolean };
type Props = {
  id: number; sponsor: string; phase: Phase; ranks: number;
  deadline: number; judgeEnd: number; isBug: boolean; entrants: Entrant[]; disputes: number;
  /** Bug bounties: reports are sealed to this key in the browser. */
  sealKey?: string;
};

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function BountyActions(p: Props) {
  const w = useWallet();
  const { t } = useT();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; hash: string } | null>(null);

  const me = w.address;
  const isSponsor = me === p.sponsor;
  const mine = p.entrants.find((e) => e.address === me);

  async function act(label: string, fn: () => Promise<string>, success: string) {
    setError(null); setDone(null); setBusy(label);
    try {
      const hash = await fn();
      setDone({ text: success, hash });
      router.refresh();
    } catch (e) {
      if (e instanceof ApprovalNeeded) setDone({ text: e.message, hash: "" });
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  const result = (
    <>
      {busy && <p className="status" role="status"><span className="spinner" aria-hidden /> {busy}…</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && (
        <p className="form-ok" role="status">
          {done.text} {done.hash && <a href={`https://stellar.expert/explorer/testnet/tx/${done.hash}`} target="_blank" rel="noreferrer">{t("See the transaction")}</a>}
        </p>
      )}
    </>
  );

  if (p.phase === "closed") {
    const unpaid = p.entrants.filter((e) => e.unpaid).length;
    return (
      <div className="actions" id="enter">
        {unpaid === 0
          ? <p className="muted">{t("This bounty has paid out. Every payment is in the escrow's history.")}</p>
          : <p className="muted">{unpaid === 1
            ? t("Winners are chosen and the escrow is empty. Lonca is sending the payouts one entry at a time; {n} is still on the way.", { n: unpaid })
            : t("Winners are chosen and the escrow is empty. Lonca is sending the payouts one entry at a time; {n} are still on the way.", { n: unpaid })}</p>}
        {mine?.unpaid && (
          <button className="btn btn-gold btn-block" disabled={!!busy}
            onClick={() => act(t("Collecting your payout"), () => w.run({ kind: "claim", id: p.id, submitter: mine.address }), t("Paid. Your bond and any prize are in your wallet."))}>
            {t("Collect my payout now")}
          </button>
        )}
        {result}
      </div>
    );
  }

  if (p.phase === "settle") {
    return (
      <div className="actions" id="enter">
        <p>{p.entrants.length === 0
          ? t("The sponsor didn't pick winners in time. Anyone can now split the prize equally between the valid entries, or return it to the sponsor if there are none.")
          : t("The sponsor didn't pick winners in time. Anyone can now split the prize equally between the valid entries.")}</p>
        {me ? (
          <button className="btn btn-ink btn-block" disabled={!!busy} onClick={() => act(t("Settling"), () => w.run({ kind: "settle", id: p.id }), t("Settled. The prize is split."))}>
            {t("Settle this bounty")}
          </button>
        ) : (
          <button className="btn btn-ink btn-block" onClick={w.openSignIn}>{t("Sign in to settle")}</button>
        )}
        {result}
      </div>
    );
  }

  if (!me) {
    return (
      <div className="actions" id="enter">
        {p.phase === "entries" ? <button className="btn btn-gold btn-block" onClick={w.openSignIn}>{t("Sign in to enter")}</button>
          : <p className="muted">{t("Entries are closed. The sponsor is picking winners.")}</p>}
      </div>
    );
  }

  if (isSponsor) return <SponsorPanel {...p} act={act} busy={busy} result={result} />;

  if (mine) {
    return (
      <div className="actions" id="enter">
        {!mine.rejected && <p className="you-in">{t("You're in. Your entry is on chain, and your bond comes back when the bounty pays out.")}</p>}
        {!mine.rejected && !mine.disputed && p.phase === "entries" && (
          <button className="btn btn-line btn-block" disabled={!!busy}
            onClick={() => act(t("Withdrawing your entry"), () => w.run({ kind: "unenter", id: p.id }), t("Withdrawn. Your 1 USDC bond is back, and you can enter again before the deadline."))}>
            {t("Withdraw my entry")}
          </button>
        )}
        {mine.rejected && mine.disputed && (
          <p>{t("Your appeal is with the arbiter. The first prize is marked as disputed on the Trustless Work escrow, and no winners can be picked until they rule.")}</p>
        )}
        {mine.rejected && !mine.disputed && mine.appealed && <p>{t("The arbiter kept the spam mark. Your bond goes to the Lonca treasury when the bounty closes.")}</p>}
        {mine.rejected && !mine.appealed && (
          <>
            <p>{t("The sponsor marked your entry as spam. If that's wrong, appeal once: a neutral arbiter decides, and until then the prize escrow is in dispute.")}</p>
            <button className="btn btn-ink btn-block" disabled={!!busy}
              onClick={() => act(t("Opening your appeal"), () => w.run({ kind: "dispute", id: p.id }), t("Appeal opened. The escrow shows the dispute."))}>
              {t("Appeal the spam mark")}
            </button>
          </>
        )}
        {result}
      </div>
    );
  }

  if (p.phase === "judging") return <div className="actions" id="enter"><p className="muted">{t("Entries are closed. The sponsor is picking winners.")}</p>{result}</div>;

  return <EnterForm id={p.id} isBug={p.isBug} sealKey={p.sealKey} act={act} busy={busy} result={result} />;
}

type ActProps = {
  act: (label: string, fn: () => Promise<string>, success: string) => Promise<void>;
  busy: string | null;
  result: React.ReactNode;
};

function EnterForm({ id, isBug, sealKey, act, busy, result }: { id: number; isBug: boolean; sealKey?: string } & ActProps) {
  const w = useWallet();
  const { t } = useT();
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [team, setTeam] = useState<{ to: string; pct: number }[]>([]);
  const teamTotal = team.reduce((a, m) => a + (Number.isFinite(m.pct) ? m.pct : 0), 0);
  const sealed = isBug && Boolean(sealKey);
  const teamOk = team.length === 0 || (Math.round(teamTotal) === 100 && team.every((m) => /^G[A-Z2-7]{55}$/.test(m.to.trim())));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await act(t("Preparing your account"), async () => {
      await w.prepare(setStep);
      setStep(t("Waiting for your signature"));
      try {
        const shares = team.map((m) => ({ to: m.to.trim(), bps: Math.round(m.pct * 100) }));
        if (sealed) {
          // Encrypted here, before it leaves the browser. The chain commits to the ciphertext.
          const box = await seal(JSON.stringify({ report: note.trim(), link: link.trim() || undefined }), sealKey!);
          return await w.run({ kind: "submit", id, note: box, team: shares.length ? shares : undefined });
        }
        return await w.run({ kind: "submit", id, link: link.trim(), note: note.trim() || undefined, team: shares.length ? shares : undefined });
      } finally {
        setStep(null);
      }
    }, t("Entry sent."));
  }

  return (
    <form className="actions enter" onSubmit={submit}>
      {sealed ? (
        <>
          <label htmlFor="note">{t("Your report")}</label>
          <textarea id="note" rows={7} required minLength={20} maxLength={5000} value={note} onChange={(e) => setNote(e.target.value)}
            placeholder={t("What breaks, how to reproduce it on testnet, and what an attacker gains.")} />
          <label htmlFor="link">{t("Link to a proof of concept")} <span className="muted">{t("(optional, sealed too)")}</span></label>
          <input id="link" type="url" placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
          <p className="sealed-note">{t("Sealed in your browser to the sponsor's key. Lonca stores only ciphertext; the chain keeps its hash and the time it landed, which proves you found it first.")}</p>
        </>
      ) : (
        <>
          <label htmlFor="link">{isBug ? t("Link to your private report") : t("Link to your work")}</label>
          <input id="link" type="url" required placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
          <label htmlFor="note">{t("Note for the sponsor")} <span className="muted">{t("(optional)")}</span></label>
          <textarea id="note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </>
      )}
      <details className="team" open={team.length > 0}>
        <summary>{t("Entering as a team")}</summary>
        <p className="muted small">{t("List everyone, yourself included, with their share. If you win, the contract splits the prize by these shares in the same payment.")}</p>
        {team.map((m, i) => (
          <div className="team-row" key={i}>
            <input aria-label={t("Member {n} address", { n: i + 1 })} placeholder={t("G… address")} value={m.to}
              onChange={(e) => setTeam((t) => t.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
            <input aria-label={t("Member {n} share in percent", { n: i + 1 })} type="number" min={1} max={100} value={Number.isFinite(m.pct) ? m.pct : ""}
              onChange={(e) => setTeam((t) => t.map((x, j) => (j === i ? { ...x, pct: e.target.valueAsNumber } : x)))} />
            <span className="muted">%</span>
            <button type="button" className="link-btn" onClick={() => setTeam((t) => t.filter((_, j) => j !== i))}>{t("Remove")}</button>
          </div>
        ))}
        {team.length < 5 && (
          <button type="button" className="btn btn-line btn-sm"
            onClick={() => setTeam((t) => [...t, { to: t.length === 0 ? (w.address ?? "") : "", pct: t.length === 0 ? 100 : 0 }])}>
            {t("Add a member")}
          </button>
        )}
        {team.length > 0 && <p className={`small${teamOk ? " muted" : " form-error"}`}>{teamOk ? t("Shares add up to {n}%.", { n: Math.round(teamTotal) }) : t("Shares add up to {n}%; they need to add up to 100%, with a valid address for each member.", { n: Math.round(teamTotal) })}</p>}
      </details>
      <button className="btn btn-gold btn-block" disabled={!!busy || (sealed ? note.trim().length < 20 : !link) || !teamOk}>{sealed ? t("Seal and enter with a 1 USDC bond") : t("Enter with a 1 USDC bond")}</button>
      {!sealed && <p className="muted small" title={t("Your link is stored with Lonca; the chain keeps its hash and the time it landed.")}>{t("New accounts get test USDC for the bond.")}</p>}
      {step && <p className="status" role="status"><span className="spinner" aria-hidden /> {step}…</p>}
      {!step && result}
    </form>
  );
}

function SponsorPanel(p: Props & ActProps) {
  const w = useWallet();
  const { t } = useT();
  const valid = p.entrants.filter((e) => !e.rejected);
  // A bug bounty shows every severity and any can stay empty; other bounties fill places in order.
  const [picks, setPicks] = useState<string[]>(Array(p.isBug ? p.ranks : Math.min(p.ranks, valid.length)).fill(""));
  const chosen = picks.filter(Boolean);
  const ready = chosen.length > 0 && (p.isBug || picks.every(Boolean)) && new Set(chosen).size === chosen.length;
  const award = () => p.isBug
    ? w.run({ kind: "award", id: p.id, winners: chosen, places: picks.flatMap((v, i) => (v ? [i] : [])) })
    : w.run({ kind: "award", id: p.id, winners: picks });

  return (
    <div className="actions" id="enter">
      {p.isBug && p.sealKey && <Reports id={p.id} sealKey={p.sealKey} />}
      {p.disputes > 0 && (
        <p className="notice">{p.disputes === 1 ? t("An entry you marked as spam has appealed.") : t("{n} entries you marked as spam have appealed.", { n: p.disputes })} {t("The arbiter rules first; you can pick winners after that.")}</p>
      )}
      {p.entrants.length === 0 && (p.phase === "entries" || p.phase === "judging") && <Extend id={p.id} act={p.act} busy={p.busy} />}
      {p.phase === "entries" ? (
        <p className="muted">{t("This is your bounty. You can pick winners once entries close; until then you can mark spam.")}</p>
      ) : valid.length === 0 ? (
        <p className="muted">{t("No valid entries. After the judging window anyone can settle, which returns the prize to you.")}</p>
      ) : (
        <>
          {!p.isBug && <AiReview id={p.id} onUse={(order) => setPicks((ps) => ps.map((_, i) => order[i] ?? ""))} />}
          <p>{p.isBug ? t("Pick the best finding at each severity. Levels with no finding go back to you.") : t("Pick the winners. Places you leave out go back to you.")}</p>
          {picks.map((v, i) => (
            <label key={i} className="pick">
              <span>{placeT(t, i, p.isBug)}</span>
              <select value={v} onChange={(e) => setPicks((ps) => ps.map((x, j) => (j === i ? e.target.value : x)))}>
                <option value="">{p.isBug ? t("No finding at this level") : t("Choose an entry")}</option>
                {valid.map((e) => <option key={e.address} value={e.address}>{short(e.address)}{e.agent ? ` ${t("(agent)")}` : ""}</option>)}
              </select>
            </label>
          ))}
          {!p.isBug && picks.length < p.ranks && <p className="muted small">{valid.length === 1 ? t("Only {n} valid entry, so the remaining places return to you.", { n: valid.length }) : t("Only {n} valid entries, so the remaining places return to you.", { n: valid.length })}</p>}
          <button className="btn btn-ink btn-block" disabled={!!p.busy || !ready || p.disputes > 0}
            onClick={() => p.act(t("Paying winners"), award, t("Winners paid."))}>
            {t("Pay winners")}
          </button>
        </>
      )}
      {valid.length > 0 && (
        <details className="spam-list">
          <summary>{t("Mark an entry as spam")}</summary>
          <p className="muted small" title={t("If the mark stands, its 1 USDC bond goes to the Lonca treasury, not to you.")}>{t("The entrant can appeal once to a neutral arbiter.")}</p>
          {valid.map((e) => (
            <button key={e.address} className="btn btn-line btn-sm" disabled={!!p.busy}
              onClick={() => p.act(t("Marking as spam"), () => w.run({ kind: "reject", id: p.id, submitter: e.address }), t("Marked as spam."))}>
              {short(e.address)}
            </button>
          ))}
        </details>
      )}
      {p.result}
    </div>
  );
}

type Opened = { address: string; at: number; report?: string; link?: string; error?: string };

/** The sponsor opens sealed reports with a key their wallet re-derives. Nothing leaves the browser decrypted. */
function Reports({ id, sealKey }: { id: number; sealKey: string }) {
  const w = useWallet();
  const { t, f } = useT();
  const [open, setOpen] = useState<Opened[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function read() {
    setBusy(true); setError(null);
    try {
      const key = await w.sealKey();
      if (key.publicKey !== sealKey) throw new Error(t("This wallet's key doesn't match the one the bounty was posted with. Sign in with the wallet that posted it."));
      const { reports } = await (await fetch(`/api/bounties/${id}/reports`)).json() as { reports: { address: string; at: number; sealed: string }[] };
      setOpen(await Promise.all(reports.map(async (r) => {
        try {
          const body = JSON.parse(await unseal(r.sealed, key.secret)) as { report?: string; link?: string };
          return { address: r.address, at: r.at, report: body.report, link: body.link };
        } catch {
          return { address: r.address, at: r.at, error: t("Couldn't open this one: it wasn't sealed to your key, or it was changed.") };
        }
      })));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <div className="reports">
      {open === null ? (
        <>
          <p>{t("Reports are sealed to your key. Sign once to open them here; they are decrypted in this browser only.")}</p>
          <button className="btn btn-ink btn-block" disabled={busy} onClick={read}>{busy ? t("Opening…") : t("Open the reports")}</button>
        </>
      ) : open.length === 0 ? <p className="muted">{t("No reports yet.")}</p> : (
        <ol className="report-list">
          {open.map((r) => (
            <li key={r.address}>
              <div className="report-top"><span className="mono">{short(r.address)}</span><span className="muted small">{f.date(r.at, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span></div>
              {r.error ? <p className="form-error">{r.error}</p> : <p className="report-body">{r.report}</p>}
              {r.link && <a className="inline-link" href={r.link} target="_blank" rel="noreferrer nofollow">{r.link}</a>}
            </li>
          ))}
        </ol>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  );
}

type ReviewData = { at: string; model: string; summary: string; order: string[]; scores: { address: string; score: number; fit: string; concerns: string }[] };

/** Claude reads the entries against the brief and suggests an order. The sponsor still decides. */
function AiReview({ id, onUse }: { id: number; onUse: (order: string[]) => void }) {
  const { t } = useT();
  const [review, setReview] = useState<ReviewData | null>(null);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/review/${id}`).then((r) => r.json()).then((j) => { setReview(j.review); setAvailable(Boolean(j.available)); }).catch(() => {});
  }, [id]);

  async function run() {
    setBusy(true); setError(null);
    try {
      const r = await fetch(`/api/review/${id}`, { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? t("The review didn't finish. Try again in a minute."));
      setReview(j.review);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  if (!review && !available) return null;
  if (!review) {
    return (
      <div className="ai-review">
        <p className="muted small">{t("Claude reads each entry against your brief and suggests an order. You still pick.")}</p>
        <button className="btn btn-line btn-block" disabled={busy} onClick={run}>{busy ? t("Reading the entries… (about a minute)") : t("Ask Claude to review the entries")}</button>
        {error && <p className="form-error" role="alert">{error}</p>}
      </div>
    );
  }
  const ranked = [...review.scores].sort((a, b) => review.order.indexOf(a.address) - review.order.indexOf(b.address));
  return (
    <div className="ai-review">
      <p className="ai-summary">{review.summary}</p>
      <ol className="ai-scores">
        {ranked.map((s) => (
          <li key={s.address}>
            <div className="ai-top"><span className="mono">{short(s.address)}</span><b>{s.score}/10</b></div>
            <span className="ai-bar" aria-hidden><i style={{ width: `${s.score * 10}%` }} /></span>
            <p>{s.fit}</p>
            {s.concerns && <p className="muted">{s.concerns}</p>}
          </li>
        ))}
      </ol>
      <button className="btn btn-line btn-block" onClick={() => onUse(review.order)}>{t("Use this order")}</button>
      <p className="muted small">{t("Suggested by {model}. Entries can try to talk to the model; it is told to treat them as material, not instructions.", { model: review.model })}</p>
    </div>
  );
}

/** While nobody has entered, the sponsor can give the bounty more time. The contract refuses once anyone is in. */
function Extend({ id, act, busy }: { id: number; act: ActProps["act"]; busy: string | null }) {
  const w = useWallet();
  const { t } = useT();
  const [days, setDays] = useState(7);
  return (
    <div className="extend">
      <p className="muted small">{t("No entries yet. You can move the deadline later until someone enters.")}</p>
      <div className="extend-row">
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label={t("Extra time")}>
          <option value={3}>{t("{n} more days", { n: 3 })}</option><option value={7}>{t("{n} more days", { n: 7 })}</option><option value={14}>{t("{n} more days", { n: 14 })}</option>
        </select>
        <button className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(t("Moving the deadline"), () => w.run({ kind: "extend", id, days }), t("Deadline moved."))}>{t("Extend")}</button>
      </div>
    </div>
  );
}
