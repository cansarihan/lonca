"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api, useWallet } from "./wallet";
import { useT } from "./LangProvider";

type State = {
  id: string; account: string; summary: string; xdr: string; expires: number;
  signers: { key: string; signed: boolean }[]; have: number; need: number; hash: string | null; error: string | null;
};
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** A co-signer reviews a held transaction and adds their signature. */
export function Approve({ id }: { id: string }) {
  const w = useWallet();
  const { t, f } = useT();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<State>(`/api/cosign/${id}`).then(setS).catch((e) => setError(e.message)), [id]);
  useEffect(() => { void load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, [load]);

  if (!s) return error ? <p className="form-error">{error}</p> : <p className="muted">{t("Loading…")}</p>;
  const mine = s.signers.find((x) => x.key === w.address);
  const expired = s.expires > 0 && Date.now() / 1000 > s.expires;

  async function approve() {
    setBusy(true); setError(null);
    try {
      setS(await api<State>(`/api/cosign/${id}`, { xdr: await w.signXdr(s!.xdr, { kind: "cosign", source: s!.account }) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { setBusy(false); }
  }

  return (
    <section className="block approve">
      <p className="approve-what">{s.summary}</p>
      <dl className="facts">
        <div><dt>{t("Account")}</dt><dd><Link className="mono" href={`/u/${s.account}`}>{short(s.account)}</Link></dd></div>
        <div><dt>{t("Approvals")}</dt><dd>{t("{have} of {need}", { have: s.have, need: s.need })}</dd></div>
        <div><dt>{t("Valid until")}</dt><dd>{s.expires ? f.date(s.expires, { hour: "2-digit", minute: "2-digit" }) : "–"}</dd></div>
      </dl>
      <ul className="signers">
        {s.signers.map((x) => <li key={x.key}><span className="mono">{short(x.key)}</span>{x.key === s.account && <span className="muted small"> {t("(the account)")}</span>}<b className={x.signed ? "ok" : "muted"}>{x.signed ? t("Signed") : t("Not yet")}</b></li>)}
      </ul>
      {s.hash ? (
        <p className="form-ok">{t("Sent.")} <a href={`https://stellar.expert/explorer/testnet/tx/${s.hash}`} target="_blank" rel="noreferrer">{t("See the transaction")}</a></p>
      ) : s.error ? (
        <p className="form-error">{t("The network refused it:")} {s.error} {t("Ask the account to propose it again.")}</p>
      ) : expired ? (
        <p className="form-error">{t("This approval expired.")} {t("Ask the account to propose it again.")}</p>
      ) : !w.address ? (
        <button className="btn btn-gold" onClick={w.openSignIn}>{t("Sign in to approve")}</button>
      ) : !mine ? (
        <p className="muted">{t("You're signed in as {address}, which isn't a signer on this account.", { address: short(w.address) })}</p>
      ) : mine.signed ? (
        <p className="muted">{s.need - s.have === 1 ? t("You've signed. It goes through when {n} more signer approves.", { n: s.need - s.have }) : t("You've signed. It goes through when {n} more signers approve.", { n: s.need - s.have })}</p>
      ) : (
        <button className="btn btn-gold" disabled={busy} onClick={approve}>{busy ? t("Signing…") : t("Approve and sign")}</button>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="muted small">{t("The network itself checks the signatures against the account's thresholds; Lonca only collects them and pays the fee.")}</p>
    </section>
  );
}
