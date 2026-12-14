"use client";
import { useEffect, useState } from "react";
import { api, useWallet, ApprovalNeeded } from "./wallet";

type Control = { threshold: number; signers: { key: string; weight: number }[] };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Add co-signers to this account, so awards, spam marks and withdrawals need more than one signature. */
export function SharedControl() {
  const w = useWallet();
  const [c, setC] = useState<Control | null>(null);
  const [keys, setKeys] = useState<string[]>([""]);
  const [need, setNeed] = useState(2);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (w.address) api<Control>(`/api/control?address=${w.address}`).then(setC).catch(() => setC(null));
  }, [w.address, w.account]);
  if (!w.address || !c) return null;

  if (c.threshold > 1) {
    return (
      <section className="prize-card cashout">
        <h2>Shared control</h2>
        <p className="muted small">Payments and contract calls from this account need {c.threshold} of {c.signers.length} signatures. Changing signers needs the same.</p>
        <ul className="signers">{c.signers.map((s) => <li key={s.key}><span className="mono">{short(s.key)}</span>{s.key === w.address && <span className="muted small"> (you)</span>}</li>)}</ul>
      </section>
    );
  }

  const valid = keys.map((k) => k.trim()).filter(Boolean);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await w.prepare();
      await w.run({ kind: "cosigners", cosigners: valid, threshold: need });
      setMsg({ ok: true, text: `Done. From now on this account needs ${need} signatures.` });
    } catch (err) {
      setMsg({ ok: err instanceof ApprovalNeeded, text: err instanceof Error ? err.message : String(err) });
    } finally { setBusy(false); }
  }

  return (
    <form className="prize-card cashout" onSubmit={save}>
      <h2>Shared control</h2>
      <p className="muted small">For a team or a DAO: add co-signers and the network will need several signatures to pay winners, mark spam or withdraw. Lonca sponsors the signers&apos; reserves.</p>
      {keys.map((k, i) => (
        <input key={i} className="mono" placeholder="Co-signer G…" value={k} aria-label={`Co-signer ${i + 1}`}
          onChange={(e) => setKeys((ks) => ks.map((x, j) => (j === i ? e.target.value : x)))} />
      ))}
      {keys.length < 4 && <button type="button" className="link-btn" onClick={() => setKeys((ks) => [...ks, ""])}>Add another co-signer</button>}
      <label htmlFor="need">Signatures needed</label>
      <select id="need" value={need} onChange={(e) => setNeed(Number(e.target.value))}>
        {Array.from({ length: Math.max(1, valid.length) }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{n} of {valid.length + 1}</option>)}
      </select>
      <button className="btn btn-ink btn-block" disabled={busy || valid.length === 0 || need > valid.length + 1}>{busy ? "Waiting for your signature…" : "Add co-signers"}</button>
      {msg && <p className={msg.ok ? "form-ok" : "form-error"} role="status">{msg.text}</p>}
    </form>
  );
}
