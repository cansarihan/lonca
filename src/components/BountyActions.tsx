"use client";
/** What the signed-in person can do on a bounty right now: enter, pick winners, mark spam, or settle. */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet } from "./wallet";

type Phase = "entries" | "judging" | "settle" | "closed";
type Entrant = { address: string; rejected: boolean; agent: boolean; disputed: boolean; appealed: boolean };
type Props = {
  id: number; sponsor: string; phase: Phase; ranks: number;
  deadline: number; judgeEnd: number; isBug: boolean; entrants: Entrant[]; disputes: number;
};

const RANK = ["1st", "2nd", "3rd", "4th", "5th"];
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export function BountyActions(p: Props) {
  const w = useWallet();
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
      setError(e instanceof Error ? e.message : String(e));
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
          {done.text} <a href={`https://stellar.expert/explorer/testnet/tx/${done.hash}`} target="_blank" rel="noreferrer">See the transaction</a>
        </p>
      )}
    </>
  );

  if (p.phase === "closed") return <div className="actions"><p className="muted">This bounty has paid out. Every payment is in the escrow&apos;s history.</p>{result}</div>;

  if (p.phase === "settle") {
    return (
      <div className="actions">
        <p>The sponsor didn&apos;t pick winners in time. Anyone can now split the prize equally between the valid entries{p.entrants.length === 0 ? ", or return it to the sponsor if there are none" : ""}.</p>
        {me ? (
          <button className="btn btn-ink btn-block" disabled={!!busy} onClick={() => act("Settling", () => w.run({ kind: "settle", id: p.id }), "Settled. The prize is split.")}>
            Settle this bounty
          </button>
        ) : (
          <button className="btn btn-ink btn-block" onClick={w.openSignIn}>Sign in to settle</button>
        )}
        {result}
      </div>
    );
  }

  if (!me) {
    return (
      <div className="actions">
        {p.phase === "entries" ? <button className="btn btn-gold btn-block" onClick={w.openSignIn}>Sign in to enter</button>
          : <p className="muted">Entries are closed. The sponsor is picking winners.</p>}
      </div>
    );
  }

  if (isSponsor) return <SponsorPanel {...p} act={act} busy={busy} result={result} />;

  if (mine) {
    return (
      <div className="actions">
        {!mine.rejected && <p className="you-in">You&apos;re in. Your entry is on chain, and your bond comes back when the bounty pays out.</p>}
        {mine.rejected && mine.disputed && (
          <p>Your appeal is with the arbiter. The first prize is marked as disputed on the Trustless Work escrow, and no winners can be picked until they rule.</p>
        )}
        {mine.rejected && !mine.disputed && mine.appealed && <p>The arbiter kept the spam mark. Your bond goes to the Lonca treasury when the bounty closes.</p>}
        {mine.rejected && !mine.appealed && (
          <>
            <p>The sponsor marked your entry as spam. If that&apos;s wrong, appeal once: a neutral arbiter decides, and until then the prize escrow is in dispute.</p>
            <button className="btn btn-ink btn-block" disabled={!!busy}
              onClick={() => act("Opening your appeal", () => w.run({ kind: "dispute", id: p.id }), "Appeal opened. The escrow shows the dispute.")}>
              Appeal the spam mark
            </button>
          </>
        )}
        {result}
      </div>
    );
  }

  if (p.phase === "judging") return <div className="actions"><p className="muted">Entries are closed. The sponsor is picking winners.</p>{result}</div>;

  return <EnterForm id={p.id} isBug={p.isBug} act={act} busy={busy} result={result} />;
}

type ActProps = {
  act: (label: string, fn: () => Promise<string>, success: string) => Promise<void>;
  busy: string | null;
  result: React.ReactNode;
};

function EnterForm({ id, isBug, act, busy, result }: { id: number; isBug: boolean } & ActProps) {
  const w = useWallet();
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [team, setTeam] = useState<{ to: string; pct: number }[]>([]);
  const teamTotal = team.reduce((a, m) => a + (Number.isFinite(m.pct) ? m.pct : 0), 0);
  const teamOk = team.length === 0 || (Math.round(teamTotal) === 100 && team.every((m) => /^G[A-Z2-7]{55}$/.test(m.to.trim())));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    await act("Preparing your account", async () => {
      await w.prepare(setStep);
      setStep("Waiting for your signature");
      try {
        const shares = team.map((m) => ({ to: m.to.trim(), bps: Math.round(m.pct * 100) }));
        return await w.run({ kind: "submit", id, link: link.trim(), note: note.trim() || undefined, team: shares.length ? shares : undefined });
      } finally {
        setStep(null);
      }
    }, "Entry sent.");
  }

  return (
    <form className="actions enter" onSubmit={submit}>
      <label htmlFor="link">{isBug ? "Link to your private report" : "Link to your work"}</label>
      <input id="link" type="url" required placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
      <label htmlFor="note">Note for the sponsor <span className="muted">(optional)</span></label>
      <textarea id="note" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      <details className="team" open={team.length > 0}>
        <summary>Entering as a team</summary>
        <p className="muted small">List everyone, yourself included, with their share. If you win, the contract splits the prize by these shares in the same payment.</p>
        {team.map((m, i) => (
          <div className="team-row" key={i}>
            <input aria-label={`Member ${i + 1} address`} placeholder="G… address" value={m.to}
              onChange={(e) => setTeam((t) => t.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
            <input aria-label={`Member ${i + 1} share in percent`} type="number" min={1} max={100} value={Number.isFinite(m.pct) ? m.pct : ""}
              onChange={(e) => setTeam((t) => t.map((x, j) => (j === i ? { ...x, pct: e.target.valueAsNumber } : x)))} />
            <span className="muted">%</span>
            <button type="button" className="link-btn" onClick={() => setTeam((t) => t.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        {team.length < 5 && (
          <button type="button" className="btn btn-line btn-sm"
            onClick={() => setTeam((t) => [...t, { to: t.length === 0 ? (w.address ?? "") : "", pct: t.length === 0 ? 100 : 0 }])}>
            Add a member
          </button>
        )}
        {team.length > 0 && <p className={`small${teamOk ? " muted" : " form-error"}`}>Shares add up to {Math.round(teamTotal)}%{teamOk ? "." : "; they need to add up to 100%, with a valid address for each member."}</p>}
      </details>
      <button className="btn btn-gold btn-block" disabled={!!busy || !link || !teamOk}>Enter with a 1 USDC bond</button>
      <p className="muted small">Your link is stored with Lonca; the chain keeps its hash and the time it landed. New accounts get test USDC for the bond.</p>
      {step && <p className="status" role="status"><span className="spinner" aria-hidden /> {step}…</p>}
      {!step && result}
    </form>
  );
}

function SponsorPanel(p: Props & ActProps) {
  const w = useWallet();
  const valid = p.entrants.filter((e) => !e.rejected);
  const [picks, setPicks] = useState<string[]>(Array(Math.min(p.ranks, valid.length)).fill(""));
  const ready = picks.length > 0 && picks.every(Boolean) && new Set(picks).size === picks.length;

  return (
    <div className="actions">
      {p.disputes > 0 && (
        <p className="notice">{p.disputes === 1 ? "An entry you marked as spam has appealed." : `${p.disputes} entries you marked as spam have appealed.`} The arbiter rules first; you can pick winners after that.</p>
      )}
      {p.phase === "entries" ? (
        <p className="muted">This is your bounty. You can pick winners once entries close; until then you can mark spam.</p>
      ) : valid.length === 0 ? (
        <p className="muted">No valid entries. After the judging window anyone can settle, which returns the prize to you.</p>
      ) : (
        <>
          <p>Pick the winners. Places you leave out go back to you.</p>
          {picks.map((v, i) => (
            <label key={i} className="pick">
              <span>{RANK[i]}</span>
              <select value={v} onChange={(e) => setPicks((ps) => ps.map((x, j) => (j === i ? e.target.value : x)))}>
                <option value="">Choose an entry</option>
                {valid.map((e) => <option key={e.address} value={e.address}>{short(e.address)}{e.agent ? " (agent)" : ""}</option>)}
              </select>
            </label>
          ))}
          {picks.length < p.ranks && <p className="muted small">Only {valid.length} valid {valid.length === 1 ? "entry" : "entries"}, so the remaining places return to you.</p>}
          <button className="btn btn-ink btn-block" disabled={!!p.busy || !ready || p.disputes > 0}
            onClick={() => p.act("Paying winners", () => w.run({ kind: "award", id: p.id, winners: picks }), "Winners paid.")}>
            Pay winners
          </button>
        </>
      )}
      {valid.length > 0 && (
        <details className="spam-list">
          <summary>Mark an entry as spam</summary>
          <p className="muted small">If the mark stands, its 1 USDC bond goes to the Lonca treasury, not to you, so there&apos;s nothing to gain from it. The entrant can appeal once to a neutral arbiter.</p>
          {valid.map((e) => (
            <button key={e.address} className="btn btn-line btn-sm" disabled={!!p.busy}
              onClick={() => p.act("Marking as spam", () => w.run({ kind: "reject", id: p.id, submitter: e.address }), "Marked as spam.")}>
              {short(e.address)}
            </button>
          ))}
        </details>
      )}
      {p.result}
    </div>
  );
}
