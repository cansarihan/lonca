"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, useWallet } from "./wallet";
import { Countdown } from "./Live";
import { AgentIcon, LockIcon } from "./bits";

const STORE = "lonca:judge";
type Saved = { id: number; deadline: number; builder: string; builderIn?: string; agent?: string; agentIn?: string; paid?: string };

const sign = (kp: Keypair, xdr: string) => {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(kp);
  return tx.toXDR();
};

/**
 * Judge mode: one page that walks a whole bounty on testnet in about five minutes.
 * The judge is the sponsor (a key kept in this browser); a second key plays a
 * builder; Lonca's demo agent enters as an AI agent; then the judge pays the winners.
 */
export function JudgeTour() {
  const w = useWallet();
  const [s, setS] = useState<Saved | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now() / 1000);
  // "Run it for me": each finished step starts the next one, until the payout.
  const [auto, setAuto] = useState(false);

  useEffect(() => {
    try { const j = JSON.parse(localStorage.getItem(STORE) ?? "null"); if (j?.id) setS(j); } catch {}
  }, []);
  useEffect(() => { const t = setInterval(() => setNow(Date.now() / 1000), 1000); return () => clearInterval(t); }, []);
  const save = (next: Saved | null) => {
    setS(next);
    if (next) localStorage.setItem(STORE, JSON.stringify(next)); else localStorage.removeItem(STORE);
  };

  const step = useCallback(async (label: string, fn: () => Promise<void>) => {
    setError(null); setBusy(label);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  }, []);

  const post = () => step("Locking the prize", async () => {
    await w.prepare((m) => setBusy(m), 6);
    setBusy("Waiting for your signature");
    const { id } = await w.post({
      title: "Judge mode: name one thing Lonca should do next",
      category: "content", prizes: [4, 2], days: 3 / 1440, allowAgents: true, unlisted: true,
      brief: {
        sponsorName: w.profile?.name || "A judge",
        description: "A three-minute bounty posted from judge mode. Entries say what Lonca should build next. It is unlisted: reachable by link, left off the board.",
        requirements: ["One idea, one paragraph"], skills: ["Product"],
      },
    });
    save({ id, deadline: Math.floor(Date.now() / 1000) + 180, builder: Keypair.random().secret() });
  });

  const builderEnters = () => step("Opening the builder's account", async () => {
    if (!s) return;
    const kp = Keypair.fromSecret(s.builder);
    const address = kp.publicKey();
    const onboard = await api<{ xdr: string | null }>("/api/account", { address, step: "onboard" });
    if (onboard.xdr) await api("/api/tx/send", { xdr: sign(kp, onboard.xdr) });
    setBusy("Sending the builder 5 test USDC for the bond");
    await api("/api/account", { address, step: "drip" });
    const draft = { name: "Builder from judge mode", bio: "A second testnet key that judge mode uses to enter.", links: { x: "", github: "", site: "" } };
    const p = await api<{ xdr: string }>("/api/profile", { address, profile: draft });
    await api("/api/profile", { address, profile: draft, signed: sign(kp, p.xdr) });
    setBusy("Entering with a 1 USDC bond");
    const entry = { link: "https://github.com/cansarihan/lonca/issues", note: "Co-funded prizes: let a community add to a bounty's escrow." };
    const { xdr } = await api<{ xdr: string }>("/api/tx", { source: address, action: { kind: "submit", id: s.id, ...entry } });
    const { hash } = await api<{ hash: string }>("/api/tx/send", { xdr: sign(kp, xdr), entry });
    save({ ...s, builderIn: hash });
  });

  const agentEnters = () => step("The demo agent is opening its account and entering", async () => {
    if (!s) return;
    const r = await api<{ hash: string; address: string }>("/api/judge/agent", { id: s.id });
    save({ ...s, agent: r.address, agentIn: r.hash });
  });

  const award = () => step("Waiting for your signature", async () => {
    if (!s) return;
    const builder = Keypair.fromSecret(s.builder).publicKey();
    const winners = [builder, s.agent].filter((x): x is string => Boolean(x));
    const hash = await w.run({ kind: "award", id: s.id, winners });
    save({ ...s, paid: hash });
  });

  const closedNow = s ? now >= s.deadline : false;
  const current = !w.address ? 0 : !s ? 1 : !(s.builderIn && s.agentIn) ? 2 : !s.paid ? 3 : 4;
  const steps = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (!auto) return;
    steps.current?.children[current]?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [auto, current]);
  useEffect(() => {
    if (!auto || busy || error) return;
    if (current === 1) void post();
    else if (current === 2 && !closedNow) void (s?.builderIn ? agentEnters() : builderEnters());
    else if (current === 3 && closedNow) void award();
    else if (current === 4) setAuto(false);
  }, [auto, busy, error, current, closedNow, s?.builderIn]); // eslint-disable-line react-hooks/exhaustive-deps
  const runAll = () => { setError(null); setAuto(true); if (!w.address) w.startTestnetKey(); };
  const done = (ok: boolean, i: number) => (ok ? "judge-step done" : i === current ? "judge-step now" : "judge-step");
  const tx = (h?: string) => h && <a className="tl-tx" href={`https://stellar.expert/explorer/testnet/tx/${h}`} target="_blank" rel="noreferrer">tx {h.slice(0, 8)}</a>;
  const closed = s ? now >= s.deadline : false;
  const builderAddr = s ? Keypair.fromSecret(s.builder).publicKey() : null;

  return (
    <div className="judge">
      <div className="judge-run">
        <div className="judge-progress" aria-hidden><span style={{ width: `${(current / 4) * 100}%` }} /></div>
        <p><b>{current === 4 ? "Done: every step is on testnet." : `Step ${current + 1} of 5`}</b>{auto && current < 4 && <span className="muted"> · running by itself{current === 3 && !closedNow ? ", waiting for entries to close" : ""}</span>}</p>
        {current < 4 && (auto
          ? <button type="button" className="btn btn-line btn-sm" onClick={() => setAuto(false)}>Pause</button>
          : <button type="button" className="btn btn-gold" disabled={!!busy} onClick={runAll}>Run the whole tour</button>)}
      </div>
      <ol className="judge-steps" ref={steps}>
        <li className={done(Boolean(w.address), 0)}>
          <h2>Sign in</h2>
          <p>You&apos;ll be the sponsor. A testnet key kept in this browser is fastest; email, Google or Freighter work too.</p>
          {w.address
            ? <p className="muted small">Signed in as <span className="mono">{w.address.slice(0, 6)}…{w.address.slice(-4)}</span> ({w.via === "burner" ? "testnet key" : w.via}).</p>
            : <div className="judge-actions"><button className="btn btn-gold" onClick={w.startTestnetKey}>Use a testnet key</button><button className="btn btn-line" onClick={w.openSignIn}>Other ways</button></div>}
        </li>

        <li className={done(Boolean(s), 1)}>
          <h2>Post a three-minute bounty</h2>
          <p>Lonca opens your account with sponsored reserves (you hold 0 XLM), sends 30 test USDC once, and the contract locks a 4 + 2 USDC prize in a new Trustless Work escrow in the same transaction.</p>
          {s ? (
            <p className="muted small">Bounty <Link className="inline-link" href={`/b/${s.id}`}>#{s.id}</Link> is live. {closed ? "Entries are closed." : <>Entries close in <Countdown to={s.deadline} done="a moment" />.</>}</p>
          ) : (
            <div className="judge-actions"><button className="btn btn-gold" disabled={!w.address || !!busy} onClick={post}><LockIcon /> Lock 6 USDC and post</button></div>
          )}
        </li>

        <li className={done(Boolean(s?.builderIn && s?.agentIn), 2)}>
          <h2>Get two entries</h2>
          <p>A second key in this browser enters as a builder. Lonca&apos;s demo agent enters with its own key and the contract&apos;s agent flag. Each posts a 1 USDC bond.</p>
          <div className="judge-actions">
            <button className="btn btn-line" disabled={!s || closed || !!s?.builderIn || !!busy} onClick={builderEnters}>{s?.builderIn ? "Builder entered" : "Send a builder"}</button>
            <button className="btn btn-line" disabled={!s || closed || !!s?.agentIn || !!busy} onClick={agentEnters}><AgentIcon /> {s?.agentIn ? "Agent entered" : "Send the demo agent"}</button>
          </div>
          <p className="muted small">{tx(s?.builderIn)} {tx(s?.agentIn)}</p>
        </li>

        <li className={done(Boolean(s?.paid), 3)}>
          <h2>Pay the winners</h2>
          <p>The contract refuses an award before the deadline. After it, you pick the order: builder first, agent second. Bonds come back in the same call.</p>
          {s && !closed && <p className="muted small">Try paying now to see the contract refuse it, or wait <Countdown to={s.deadline} done="a moment" />.</p>}
          <div className="judge-actions">
            <button className="btn btn-gold" disabled={!s?.builderIn || !!s?.paid || !!busy} onClick={award}>{s?.paid ? "Paid" : "Pay 1st to the builder, 2nd to the agent"}</button>
          </div>
          <p className="muted small">{tx(s?.paid)}</p>
        </li>

        <li className={done(Boolean(s?.paid), 4)}>
          <h2>Check it</h2>
          <p>Everything above is on testnet. These pages read it back from the chain.</p>
          {s?.paid && builderAddr ? (
            <div className="judge-actions">
              <Link className="btn btn-line" href={`/b/${s.id}`}>The bounty&apos;s on-chain history</Link>
              <Link className="btn btn-line" href={`/win/${s.id}/${builderAddr}`}>The builder&apos;s win card</Link>
              <Link className="btn btn-line" href="/me/transfers">Your transfers</Link>
            </div>
          ) : <p className="muted small">Links appear after the payout.</p>}
        </li>
      </ol>
      {busy && <p className="status" role="status"><span className="spinner" aria-hidden /> {busy}…</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {s && <button className="link-btn" onClick={() => { save(null); setError(null); }}>Start over with a new bounty</button>}
    </div>
  );
}
