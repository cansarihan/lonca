"use client";
import { useEffect, useState } from "react";
import { api, useWallet, ApprovalNeeded } from "./wallet";
import { useT } from "./LangProvider";
import { GhostRows } from "./Ghost";

type Control = { threshold: number; signers: { key: string; weight: number }[] };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Add co-signers to this account, so awards, spam marks and withdrawals need more than one signature. */
export function SharedControl() {
  const w = useWallet();
  const { t } = useT();
  const [c, setC] = useState<Control | null | undefined>(undefined);
  const [keys, setKeys] = useState<string[]>([""]);
  const [need, setNeed] = useState(2);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (w.address) api<Control>(`/api/control?address=${w.address}`).then(setC).catch(() => setC(null));
  }, [w.address, w.account]);
  if (!w.address) return null;
  if (c === undefined) return <GhostRows n={2} />;
  if (c === null) return <p className="muted small">{t("Couldn't read this account's signers. Reload to try again.")}</p>;

  if (c.threshold > 1) {
    return (
      <section className="prize-card cashout">
        <h2>{t("Shared control")}</h2>
        <p className="muted small">{t("Payments and contract calls from this account need {n} of {m} signatures. Changing signers needs the same.", { n: c.threshold, m: c.signers.length })}</p>
        <ul className="signers">{c.signers.map((s) => <li key={s.key}><span className="mono">{short(s.key)}</span>{s.key === w.address && <span className="muted small"> {t("(you)")}</span>}</li>)}</ul>
      </section>
    );
  }

  const valid = [...new Set(keys.map((k) => k.trim()).filter(Boolean))];
  // You plus each co-signer is one signature, so the most that can be required is co-signers + 1.
  // With no co-signer the account stays at 1 of 1; with some, at least 2 (else it isn't shared).
  const max = valid.length + 1;
  const threshold = valid.length ? Math.min(Math.max(need, 2), max) : 1;
  const badKey = valid.some((k) => !/^G[A-Z2-7]{55}$/.test(k) || k === w.address);
  const reason = valid.length === 0 ? t("Add at least one co-signer address.")
    : badKey ? t("Each co-signer is another Stellar address (G…).")
    : threshold < 2 || threshold > max ? t("Signatures needed must be between 2 and {m}.", { m: max })
    : null;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (reason) return;
    setBusy(true); setMsg(null);
    try {
      await w.prepare();
      await w.run({ kind: "cosigners", cosigners: valid, threshold });
      setMsg({ ok: true, text: t("Done. From now on this account needs {n} signatures.", { n: threshold }) });
    } catch (err) {
      setMsg({ ok: err instanceof ApprovalNeeded, text: err instanceof Error ? err.message : String(err) });
    } finally { setBusy(false); }
  }

  return (
    <form className="prize-card cashout" onSubmit={save}>
      <h2>{t("Shared control")}</h2>
      <p className="muted small">{t("For a team or a DAO: add co-signers and the network will need several signatures to pay winners, mark spam or withdraw. Lonca sponsors the signers' reserves.")}</p>
      {keys.map((k, i) => (
        <input key={i} className="mono" placeholder={t("Co-signer G…")} value={k} aria-label={t("Co-signer {n}", { n: i + 1 })}
          onChange={(e) => setKeys((ks) => ks.map((x, j) => (j === i ? e.target.value : x)))} />
      ))}
      {keys.length < 4 && <button type="button" className="link-btn" onClick={() => setKeys((ks) => [...ks, ""])}>{t("Add another co-signer")}</button>}
      <label htmlFor="need">{t("Signatures needed")}</label>
      <select id="need" value={threshold} disabled={!valid.length} onChange={(e) => setNeed(Number(e.target.value))}>
        {valid.length
          ? Array.from({ length: max - 1 }, (_, i) => i + 2).map((n) => <option key={n} value={n}>{t("{n} of {m}", { n, m: max })}</option>)
          : <option value={1}>{t("{n} of {m}", { n: 1, m: 1 })}</option>}
      </select>
      <button className="btn btn-ink btn-block" disabled={busy || !!reason} aria-describedby={reason ? "need-why" : undefined}>{busy ? t("Waiting for your signature…") : t("Add co-signers")}</button>
      {reason && !busy && <p className="muted small" id="need-why">{reason}</p>}
      {msg && <p className={msg.ok ? "form-ok" : "form-error"} role="status">{msg.text}</p>}
    </form>
  );
}
