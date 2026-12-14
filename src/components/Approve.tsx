"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, useWallet } from "./wallet";

type State = {
  id: string; account: string; summary: string; xdr: string; expires: number;
  signers: { key: string; signed: boolean }[]; have: number; need: number; hash: string | null; error: string | null;
};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** A co-signer reviews a held transaction and adds their signature. */
export function Approve({ id }: { id: string }) {
  const w = useWallet();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<State>(`/api/cosign/${id}`).then(setS).catch((e) => setError(e.message)), [id]);
  useEffect(() => { void load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);

  if (!s) return error ? <p className="form-error">{error}</p> : <p className="muted">Loading…</p>;
  const mine = s.signers.find((x) => x.key === w.address);
  const expired = s.expires > 0 && Date.now() / 1000 > s.expires;

  async function approve() {
    setBusy(true); setError(null);
    try {
      setS(await api<State>(`/api/cosign/${id}`, { xdr: await w.signXdr(s!.xdr) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <section className="block approve">
      <p className="approve-what">{s.summary}</p>
      <dl className="facts">
        <div><dt>Account</dt><dd><Link className="mono" href={`/u/${s.account}`}>{short(s.account)}</Link></dd></div>
        <div><dt>Approvals</dt><dd>{s.have} of {s.need}</dd></div>
        <div><dt>Valid until</dt><dd>{s.expires ? new Date(s.expires * 1000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "–"}</dd></div>
      </dl>
      <ul className="signers">
        {s.signers.map((x) => <li key={x.key}><span className="mono">{short(x.key)}</span>{x.key === s.account && <span className="muted small"> (the account)</span>}<b className={x.signed ? "ok" : "muted"}>{x.signed ? "Signed" : "Not yet"}</b></li>)}
      </ul>
      {s.hash ? (
        <p className="form-ok">Sent. <a href={`https://stellar.expert/explorer/testnet/tx/${s.hash}`} target="_blank" rel="noreferrer">See the transaction</a></p>
      ) : s.error ? (
        <p className="form-error">The network refused it: {s.error} Ask the account to propose it again.</p>
      ) : expired ? (
        <p className="form-error">This approval expired. Ask the account to propose it again.</p>
      ) : !w.address ? (
        <button className="btn btn-gold" onClick={w.openSignIn}>Sign in to approve</button>
      ) : !mine ? (
        <p className="muted">You&apos;re signed in as {short(w.address)}, which isn&apos;t a signer on this account.</p>
      ) : mine.signed ? (
        <p className="muted">You&apos;ve signed. It goes through when {s.need - s.have} more {s.need - s.have === 1 ? "signer approves" : "signers approve"}.</p>
      ) : (
        <button className="btn btn-gold" disabled={busy} onClick={approve}>{busy ? "Signing…" : "Approve and sign"}</button>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="muted small">The network itself checks the signatures against the account&apos;s thresholds; Lonca only collects them and pays the fee.</p>
    </section>
  );
}
