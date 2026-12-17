"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { GhostRows } from "./Ghost";
import { useWallet, ApprovalNeeded } from "./wallet";
import { SharedControl } from "./SharedControl";
import { MyAgents } from "./MyAgents";
import { MeGroup } from "./MeGroup";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

type Mine = {
  wins: { id: number; title: string; rank: number; amount: number }[];
  entries: { id: number; title: string; status: number; deadline: number; rejected: boolean }[];
  posted: { id: number; title: string; status: number; total: number; submissions: number }[];
};
type Preview = {
  country: string; provider: string; currency: string; beneficiary: string | null; bank: string | null;
  rate: number | null; reference: number | null; local: number | null;
};

/** The place a win was for: 0 is an equal share of the prize, 1 to 5 a ranked place. */
const place = (t: T, r: number) =>
  [t("Equal share"), t("1st"), t("2nd"), t("3rd"), t("4th"), t("5th")][r] ?? t("{n}th", { n: r });
const SAMPLE_PIX = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";

export function MyAccount() {
  const w = useWallet();
  const { t, f } = useT();
  const [mine, setMine] = useState<Mine | null>(null);

  useEffect(() => {
    if (!w.address) return setMine(null);
    fetch(`/api/me?address=${w.address}`).then((r) => r.json()).then(setMine).catch(() => setMine(null));
  }, [w.address]);

  if (!w.address) return null;

  const earned = mine?.wins.reduce((a, x) => a + x.amount, 0) ?? 0;

  return (
    <>
      <dl className="app-stats me-stats">
        <div><dt>{t("Balance")}</dt><dd title={f.exact(w.account?.usdc ?? 0)}>{f.usd(w.account?.usdc ?? 0)} <span>USDC</span></dd></div>
        <div><dt>{t("Won on Lonca")}</dt><dd title={f.exact(earned)}>{f.usd(earned)} <span>USDC</span></dd></div>
        <div><dt>{t("Entries")}</dt><dd>{mine?.entries.length ?? "–"}</dd></div>
        <div><dt>{t("Bounties posted")}</dt><dd>{mine?.posted.length ?? "–"}</dd></div>
      </dl>

      <ForYou address={w.address} />

      <div className="detail-grid">
        <div className="detail-main">
          <section className="block" id="wins">
            <h2>{t("Wins")}</h2>
            {/* Skeleton only while loading; once loaded, either the list or the empty note. */}
            {!mine ? <GhostRows n={2} /> : mine.wins.length ? (
              <ul className="me-list">
                {mine.wins.map((x) => (
                  <li key={`${x.id}-${x.rank}`}><Link href={`/b/${x.id}`}>{x.title}</Link><span className="won" title={f.exact(x.amount)}>{place(t, x.rank)} · {f.usd(x.amount)} USDC</span><Link className="share-win" href={`/win/${x.id}/${w.address}`}>{t("Share")}</Link></li>
                ))}
              </ul>
            ) : <GhostRows n={0} note={t("No wins yet. Every one you get is recorded by the contract against this address.")} />}
          </section>

          <section className="block" id="entries">
            <h2>{t("Entries")}</h2>
            {!mine ? <GhostRows n={2} /> : mine.entries.length ? (
              <ul className="me-list">
                {mine.entries.map((x) => (
                  <li key={x.id}>
                    <Link href={`/b/${x.id}`}>{x.title}</Link>
                    <span className="muted">{x.rejected ? t("Marked as spam") : x.status !== 0 ? t("Paid out") : x.deadline * 1000 > Date.now() ? t("Open") : t("Judging")}</span>
                  </li>
                ))}
              </ul>
            ) : <GhostRows n={0} note={t("You haven't entered anything yet.")} action={{ label: t("Find your first bounty"), href: "/app" }} />}
          </section>

          <section className="block" id="posted">
            <h2>{t("Bounties you funded")}</h2>
            {!mine ? <GhostRows n={1} /> : mine.posted.length ? (
              <ul className="me-list">
                {mine.posted.map((x) => (
                  <li key={x.id}>
                    <Link href={`/b/${x.id}`}>{x.title}</Link>
                    <span className="muted"><span title={f.exact(x.total)}>{f.usd(x.total)}</span> USDC · {x.submissions === 1 ? t("1 entry") : t("{n} entries", { n: x.submissions })}{x.status !== 0 ? ` · ${t("paid out")}` : ""}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">{t("None yet.")} <Link href="/new" className="inline-link">{t("Post a bounty")}</Link>{t("; the prize locks when you publish.")}</p>}
          </section>

          <MyAgents address={w.address} />
        </div>

        <aside className="detail-side me-side">
          <MeGroup title={t("Money")} label={t("Money actions")} note={t("Cash out, send USDC elsewhere or top up this account.")} tabs={[
            { id: "cashout", label: t("Cash out"), body: <CashOut balance={w.account?.usdc ?? 0} /> },
            { id: "withdraw", label: t("Withdraw"), body: <Withdraw balance={w.account?.usdc ?? 0} /> },
            { id: "receive", label: t("Receive"), body: <AddFunds address={w.address} /> },
          ]} />
          <MeGroup title={t("Security & identity")} label={t("Security and identity actions")} note={t("Who can sign for this account, and how others know it's you.")} tabs={[
            { id: "shared", label: t("Shared control"), body: <SharedControl /> },
            { id: "domain", label: t("Domain"), body: <VerifyOrg address={w.address} /> },
            { id: "github", label: "GitHub", body: <VerifyGitHub address={w.address} /> },
          ]} />
        </aside>
      </div>
    </>
  );
}

function CashOut({ balance }: { balance: number }) {
  const { t, f } = useT();
  const [amount, setAmount] = useState<number>(10);
  const [touched, setTouched] = useState(false);
  // Start from the balance once it loads, unless the person already typed an amount.
  useEffect(() => { if (!touched && balance >= 1) setAmount(Math.floor(balance)); }, [balance, touched]);
  const [qr, setQr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setPreview(null);
    try {
      const r = await fetch("/api/cashout", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ qr, amount }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setPreview(j);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="prize-card cashout" onSubmit={check}>
      <h2>{t("Cash out to a local QR")}</h2>
      <p className="muted small">{t("Paste the text of a shop or bank payment QR (PIX, QRIS, PromptPay and others). Gaian reads it and prices your USDC in that currency.")}</p>
      <label htmlFor="amt">{t("Amount")}</label>
      <div className="amount">
        <input id="amt" type="number" min={1} step="any" value={Number.isFinite(amount) ? amount : ""} onChange={(e) => { setTouched(true); setAmount(e.target.valueAsNumber); }} />
        <span>USDC</span>
      </div>
      <label htmlFor="qr">{t("Payment QR text")}</label>
      <textarea id="qr" rows={3} value={qr} onChange={(e) => setQr(e.target.value)} placeholder="000201…" className="mono" />
      <button type="button" className="link-btn" onClick={() => setQr(SAMPLE_PIX)}>{t("Use a sample PIX code")}</button>
      <button className="btn btn-ink btn-block" disabled={busy || qr.length < 20}>{busy ? t("Reading the QR…") : t("Preview payout")}</button>
      {!busy && qr.length < 20 && <p className="muted small">{t("Paste a payment QR's text to preview the payout.")}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {preview && (
        <div className="payout">
          <div className="payout-amount">
            {preview.local != null ? <>{f.num(preview.local)} <span>{preview.currency}</span></> : <span>{t("No Gaian rate for {cur}", { cur: preview.currency })}</span>}
          </div>
          <dl className="facts">
            <div><dt>{t("Pays to")}</dt><dd>{preview.beneficiary ?? t("The QR's account")} · {preview.provider?.toUpperCase()} · {preview.country}</dd></div>
            {preview.rate && <div><dt>{t("Gaian payout rate")}</dt><dd>1 USDC = {f.num(preview.rate)} {preview.currency}</dd></div>}
            {preview.rate && preview.reference && (
              <div><dt>{t("Against Reflector's on-chain rate")}</dt><dd>{t("{p}% spread", { p: f.num(((preview.reference - preview.rate) / preview.reference) * 100) })}</dd></div>
            )}
          </dl>
          <button className="btn btn-gold btn-block" type="button" disabled aria-describedby="payout-why">{t("Send payout")}</button>
          <p className="muted small" id="payout-why">{t("Sending needs a Gaian-verified (KYC) account and mainnet USDC. This testnet build stops at the quote.")}</p>
        </div>
      )}
    </form>
  );
}

/** SEP-7: scan with any Stellar wallet to send USDC to this account. */
function AddFunds({ address }: { address: string }) {
  const { t } = useT();
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/qr?to=${address}&format=uri`).then((r) => r.json()).then((j) => setUri(j.uri)).catch(() => setUri(null));
  }, [address]);
  return (
    <section className="prize-card add-funds">
      <h2>{t("Add USDC from any wallet")}</h2>
      <p className="muted small">{t("Scan with Lobstr, Freighter mobile or any wallet that reads Stellar payment links (SEP-7). The USDC lands in this account.")}</p>
      <img src={`/api/qr?to=${address}`} alt={t("Payment QR for this account")} width={180} height={180} />
      {uri && <a className="btn btn-line btn-sm" href={uri}>{t("Open in a wallet on this device")}</a>}
    </section>
  );
}

/** SEP-1: set the account's home domain, publish stellar.toml there, and Lonca shows the domain on every bounty. */
function VerifyOrg({ address }: { address: string }) {
  const w = useWallet();
  const { t } = useT();
  const [domain, setDomain] = useState("");
  const [state, setState] = useState<{ ok: boolean; domain?: string; reason?: string; v?: { domain: string } } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recheck = useCallback(() => fetch(`/api/verify?address=${address}`).then((r) => r.json()).then(setState).catch(() => {}), [address]);
  useEffect(() => { void recheck(); }, [recheck]);
  async function link(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      setBusy(t("Waiting for your signature"));
      await w.run({ kind: "domain", domain });
      setBusy(null); await recheck();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setBusy(null); }
  }
  const shown = state?.domain ?? domain;
  return (
    <section className="prize-card verify-org">
      <h2>{t("Verify your organization")}</h2>
      {state?.ok ? (
        <p>{t("Verified by")} <b>{state.v?.domain}</b>. {t("Your bounties show the domain and your logo.")}</p>
      ) : (
        <>
          <p className="muted small">{t("Link a domain you control (SEP-1). Your bounties then show it with a check, so nobody can post in your name.")}</p>
          <form onSubmit={link} className="verify-form">
            <label htmlFor="org-domain">{t("Domain")}</label>
            <input id="org-domain" placeholder="payper.live" value={domain} onChange={(e) => setDomain(e.target.value)} required maxLength={32} />
            <button className="btn btn-line btn-sm" disabled={!!busy}>{state?.domain ? t("Change domain") : t("Link domain")}</button>
          </form>
          {busy && <p className="status" role="status"><span className="spinner" aria-hidden /> {busy}…</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {state?.domain && <p className="small">{t("Linked to")} <b>{state.domain}</b>. {t("Not verified yet:")} {state.reason}</p>}
          {shown && (
            <>
              <p className="small">{t("Publish this at")} <code>https://{shown}/.well-known/stellar.toml</code>{t(", then check again:")}</p>
              <pre className="code">{`ACCOUNTS=["${address}"]

[DOCUMENTATION]
ORG_NAME="Your organization"
ORG_LOGO="https://${shown}/logo.png"`}</pre>
              <button type="button" className="btn btn-line btn-sm" onClick={() => void recheck()}>{t("Check again")}</button>
            </>
          )}
        </>
      )}
    </section>
  );
}

/** Send USDC out: to another wallet, or to an exchange deposit address, which almost always needs a memo. */
function Withdraw({ balance }: { balance: number }) {
  const w = useWallet();
  const { t } = useT();
  const [to, setTo] = useState("");
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [exchange, setExchange] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const muxed = to.trim().startsWith("M");
  // An exchange deposit address needs the memo the exchange gave you (an M-address carries its own).
  const needsMemo = exchange && !muxed && !memo.trim();
  const why = needsMemo ? t("Exchanges match deposits by memo. Copy the memo (or tag) from the exchange's deposit page, or untick the box if this is a personal wallet.") : null;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (why) return setMsg({ ok: false, text: why });
    setBusy(true); setMsg(null);
    try {
      const hash = await w.run({ kind: "withdraw", to: to.trim(), amount: Number(amount), memo: memo.trim() || undefined });
      setMsg({ ok: true, text: <>{t("Sent {n} USDC.", { n: amount })} <a href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer">{t("See the transaction")}</a>.</> });
      setAmount("");
    } catch (err) {
      setMsg({ ok: err instanceof ApprovalNeeded, text: err instanceof Error ? err.message : t("Couldn't send.") });
    } finally { setBusy(false); }
  };

  return (
    <form className="prize-card cashout withdraw" onSubmit={send}>
      <h2>{t("Withdraw USDC")}</h2>
      <p className="muted small">{t("To another Stellar wallet or an exchange. Lonca pays the network fee.")}</p>
      <label htmlFor="wd-to">{t("Destination address")}</label>
      <input id="wd-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder={t("G… or M…")} spellCheck={false} autoComplete="off" className="mono" />
      <label className="check"><input type="checkbox" checked={exchange} onChange={(e) => setExchange(e.target.checked)} /> {t("This is an exchange deposit address")}</label>
      {!muxed && (
        <>
          <label htmlFor="wd-memo">{t("Memo")} {exchange ? <span className="req">{t("required by exchanges")}</span> : <span className="muted">{t("optional")}</span>}</label>
          <input id="wd-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder={t("e.g. 104839221")} autoComplete="off" required={exchange} aria-invalid={needsMemo && !!to} />
        </>
      )}
      {muxed && <p className="muted small">{t("An M-address carries its own sub-account, so no memo is needed.")}</p>}
      <label htmlFor="wd-amt">{t("Amount")}</label>
      <div className="amount">
        <input id="wd-amt" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" />
        <button type="button" className="btn btn-line btn-sm" onClick={() => setAmount(String(balance))}>{t("Max")}</button>
      </div>
      <button className="btn btn-gold btn-block" disabled={busy || !to || !(Number(amount) > 0) || !!why} aria-describedby={why ? "wd-why" : undefined}>{busy ? t("Sending…") : t("Send {n} USDC", { n: amount || "0" })}</button>
      {why && !busy && <p className="muted small" id="wd-why">{why}</p>}
      {msg && <p className={msg.ok ? "form-ok" : "form-error"} role="status">{msg.text}</p>}
    </form>
  );
}

type Match = { id: number; title: string; sponsor: string; total: number; deadline: number; matched: string[] };

/** Open bounties that fit the skills on this profile. */
function ForYou({ address }: { address: string }) {
  const { t, f } = useT();
  const [data, setData] = useState<{ skills: string[]; bounties: Match[] } | null>(null);
  useEffect(() => {
    fetch(`/api/for-you?address=${address}`).then((r) => r.json()).then(setData).catch(() => setData(null));
  }, [address]);
  if (!data) return null;
  return (
    <section className="block for-you">
      <h2>{t("Bounties for you")}</h2>
      {data.skills.length === 0 ? (
        <p className="muted">{t("Add your skills to")} <Link className="inline-link" href="/me/profile">{t("your profile")}</Link> {t("and Lonca lists the open bounties that ask for them.")}</p>
      ) : data.bounties.length === 0 ? (
        <p className="muted">{t("No open bounty asks for {skills} right now.", { skills: data.skills.join(", ") })} <Link className="inline-link" href="/app">{t("Browse all bounties")}</Link>.</p>
      ) : (
        <ul className="for-you-list">
          {data.bounties.map((b) => (
            <li key={b.id}>
              <Link href={`/b/${b.id}`}><strong>{b.title}</strong></Link>
              <span className="muted small">{b.sponsor} · {t("matches {skills}", { skills: b.matched.length ? b.matched.join(", ") : t("your skills") })}</span>
              <b title={f.exact(b.total)}>{f.usd(b.total)} USDC</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** GitHub check for the faucet: a public gist with this address. One GitHub account, one Lonca address. */
export function VerifyGitHub({ address }: { address: string }) {
  const { t } = useT();
  const [login, setLogin] = useState<string | null | undefined>(undefined);
  const [gist, setGist] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch(`/api/account?address=${address}`).then((r) => r.json()).then((j) => setLogin(j.github ?? null)).catch(() => setLogin(null));
  }, [address]);
  async function check(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const r = await fetch("/api/account", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, step: "github", gist }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setLogin(j.login);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }
  if (login === undefined) return null;
  return (
    <section className="prize-card verify-org">
      <h2>{t("Verify with GitHub")}</h2>
      {login ? (
        <p>{t("Verified as")} <a className="inline-link" href={`https://github.com/${login}`} target="_blank" rel="noreferrer">@{login}</a>. {t("Test USDC for posting is no longer capped by your network.")}</p>
      ) : (
        <>
          <p className="muted small">{t("Test USDC is limited per network so nobody farms it with many accounts. Prove one GitHub account owns this address and the cap no longer applies to you.")}</p>
          <ol className="small gh-steps">
            <li>{t("Create a public gist at")} <a className="inline-link" href="https://gist.github.com" target="_blank" rel="noreferrer">gist.github.com</a> {t("containing your address:")}
              <button type="button" className="copy-line mono" onClick={() => { void navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? t("Copied") : address}</button>
            </li>
            <li>{t("Paste the gist's link below. Your GitHub account must be at least 30 days old.")}</li>
          </ol>
          <form onSubmit={check} className="verify-form">
            <label htmlFor="gh-gist">{t("Gist link")}</label>
            <input id="gh-gist" placeholder="https://gist.github.com/you/…" value={gist} onChange={(e) => setGist(e.target.value)} required />
            <button className="btn btn-line btn-sm" disabled={busy}>{busy ? t("Checking…") : t("Verify")}</button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
