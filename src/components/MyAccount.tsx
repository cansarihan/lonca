"use client";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { GhostRows } from "./Ghost";
import { useWallet, ApprovalNeeded } from "./wallet";
import { SharedControl } from "./SharedControl";
import { MyAgents } from "./MyAgents";

type Mine = {
  wins: { id: number; title: string; rank: number; amount: number }[];
  entries: { id: number; title: string; status: number; deadline: number; rejected: boolean }[];
  posted: { id: number; title: string; status: number; total: number; submissions: number }[];
};
type Preview = {
  country: string; provider: string; currency: string; beneficiary: string | null; bank: string | null;
  rate: number | null; reference: number | null; local: number | null;
};

const RANK = ["Equal share", "1st", "2nd", "3rd", "4th", "5th"];
const SAMPLE_PIX = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";
const fmt = (n: number, d = 2) => n.toLocaleString("en-US", { maximumFractionDigits: d });

export function MyAccount() {
  const w = useWallet();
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
        <div><dt>Balance</dt><dd>{fmt(w.account?.usdc ?? 0)} <span>USDC</span></dd></div>
        <div><dt>Won on Lonca</dt><dd>{fmt(earned)} <span>USDC</span></dd></div>
        <div><dt>Entries</dt><dd>{mine?.entries.length ?? "–"}</dd></div>
        <div><dt>Bounties posted</dt><dd>{mine?.posted.length ?? "–"}</dd></div>
      </dl>

      <ForYou address={w.address} />

      <div className="detail-grid">
        <div className="detail-main">
          <section className="block" id="wins">
            <h2>Wins</h2>
            {mine?.wins.length ? (
              <ul className="me-list">
                {mine.wins.map((x) => (
                  <li key={`${x.id}-${x.rank}`}><Link href={`/b/${x.id}`}>{x.title}</Link><span className="won">{RANK[x.rank]} · {fmt(x.amount, 3)} USDC</span><Link className="share-win" href={`/win/${x.id}/${w.address}`}>Share</Link></li>
                ))}
              </ul>
            ) : <GhostRows n={2} note="No wins yet. Every one you get is recorded by the contract against this address." />}
          </section>

          <section className="block" id="entries">
            <h2>Entries</h2>
            {mine?.entries.length ? (
              <ul className="me-list">
                {mine.entries.map((x) => (
                  <li key={x.id}>
                    <Link href={`/b/${x.id}`}>{x.title}</Link>
                    <span className="muted">{x.rejected ? "Marked as spam" : x.status !== 0 ? "Paid out" : x.deadline * 1000 > Date.now() ? "Open" : "Judging"}</span>
                  </li>
                ))}
              </ul>
            ) : <GhostRows n={2} note="You haven't entered anything yet." action={{ label: "Find your first bounty", href: "/app" }} />}
          </section>

          <section className="block" id="posted">
            <h2>Bounties you funded</h2>
            {mine?.posted.length ? (
              <ul className="me-list">
                {mine.posted.map((x) => (
                  <li key={x.id}>
                    <Link href={`/b/${x.id}`}>{x.title}</Link>
                    <span className="muted">{fmt(x.total)} USDC · {x.submissions} {x.submissions === 1 ? "entry" : "entries"}{x.status !== 0 ? " · paid out" : ""}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="muted">None yet. <Link href="/new" className="inline-link">Post a bounty</Link>; the prize locks when you publish.</p>}
          </section>

          <MyAgents address={w.address} />
        </div>

        <aside className="detail-side">
          <CashOut balance={w.account?.usdc ?? 0} />
          <Withdraw balance={w.account?.usdc ?? 0} />
          <SharedControl />
          <AddFunds address={w.address} />
          <VerifyOrg address={w.address} />
          <VerifyGitHub address={w.address} />
        </aside>
      </div>
    </>
  );
}

function CashOut({ balance }: { balance: number }) {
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
      <h2>Cash out to a local QR</h2>
      <p className="muted small">Paste the text of a shop or bank payment QR (PIX, QRIS, PromptPay and others). Gaian reads it and prices your USDC in that currency.</p>
      <label htmlFor="amt">Amount</label>
      <div className="amount">
        <input id="amt" type="number" min={1} step="any" value={Number.isFinite(amount) ? amount : ""} onChange={(e) => { setTouched(true); setAmount(e.target.valueAsNumber); }} />
        <span>USDC</span>
      </div>
      <label htmlFor="qr">Payment QR text</label>
      <textarea id="qr" rows={3} value={qr} onChange={(e) => setQr(e.target.value)} placeholder="000201…" className="mono" />
      <button type="button" className="link-btn" onClick={() => setQr(SAMPLE_PIX)}>Use a sample PIX code</button>
      <button className="btn btn-ink btn-block" disabled={busy || qr.length < 20}>{busy ? "Reading the QR…" : "Preview payout"}</button>
      {error && <p className="form-error" role="alert">{error}</p>}
      {preview && (
        <div className="payout">
          <div className="payout-amount">
            {preview.local != null ? <>{fmt(preview.local)} <span>{preview.currency}</span></> : <span>No Gaian rate for {preview.currency}</span>}
          </div>
          <dl className="facts">
            <div><dt>Pays to</dt><dd>{preview.beneficiary ?? "The QR's account"} · {preview.provider?.toUpperCase()} · {preview.country}</dd></div>
            {preview.rate && <div><dt>Gaian payout rate</dt><dd>1 USDC = {fmt(preview.rate, 4)} {preview.currency}</dd></div>}
            {preview.rate && preview.reference && (
              <div><dt>Against Reflector&apos;s on-chain rate</dt><dd>{fmt(((preview.reference - preview.rate) / preview.reference) * 100, 2)}% spread</dd></div>
            )}
          </dl>
          <button className="btn btn-gold btn-block" type="button" disabled>Send payout</button>
          <p className="muted small">Sending needs a Gaian-verified (KYC) account and mainnet USDC. This testnet build stops at the quote.</p>
        </div>
      )}
    </form>
  );
}

/** SEP-7: scan with any Stellar wallet to send USDC to this account. */
function AddFunds({ address }: { address: string }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    fetch(`/api/qr?to=${address}&format=uri`).then((r) => r.json()).then((j) => setUri(j.uri)).catch(() => setUri(null));
  }, [address]);
  return (
    <section className="prize-card add-funds">
      <h2>Add USDC from any wallet</h2>
      <p className="muted small">Scan with Lobstr, Freighter mobile or any wallet that reads Stellar payment links (SEP-7). The USDC lands in this account.</p>
      <img src={`/api/qr?to=${address}`} alt="Payment QR for this account" width={180} height={180} />
      {uri && <a className="btn btn-line btn-sm" href={uri}>Open in a wallet on this device</a>}
    </section>
  );
}

/** SEP-1: set the account's home domain, publish stellar.toml there, and Lonca shows the domain on every bounty. */
function VerifyOrg({ address }: { address: string }) {
  const w = useWallet();
  const [domain, setDomain] = useState("");
  const [state, setState] = useState<{ ok: boolean; domain?: string; reason?: string; v?: { domain: string } } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recheck = useCallback(() => fetch(`/api/verify?address=${address}`).then((r) => r.json()).then(setState).catch(() => {}), [address]);
  useEffect(() => { void recheck(); }, [recheck]);
  async function link(e: React.FormEvent) {
    e.preventDefault(); setError(null);
    try {
      setBusy("Waiting for your signature");
      await w.run({ kind: "domain", domain });
      setBusy(null); await recheck();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setBusy(null); }
  }
  const shown = state?.domain ?? domain;
  return (
    <section className="prize-card verify-org">
      <h2>Verify your organization</h2>
      {state?.ok ? (
        <p>Verified by <b>{state.v?.domain}</b>. Your bounties show the domain and your logo.</p>
      ) : (
        <>
          <p className="muted small">Link a domain you control (SEP-1). Your bounties then show it with a check, so nobody can post in your name.</p>
          <form onSubmit={link} className="verify-form">
            <label htmlFor="org-domain">Domain</label>
            <input id="org-domain" placeholder="payper.live" value={domain} onChange={(e) => setDomain(e.target.value)} required maxLength={32} />
            <button className="btn btn-line btn-sm" disabled={!!busy}>{state?.domain ? "Change domain" : "Link domain"}</button>
          </form>
          {busy && <p className="status" role="status"><span className="spinner" aria-hidden /> {busy}…</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {state?.domain && <p className="small">Linked to <b>{state.domain}</b>. Not verified yet: {state.reason}</p>}
          {shown && (
            <>
              <p className="small">Publish this at <code>https://{shown}/.well-known/stellar.toml</code>, then check again:</p>
              <pre className="code">{`ACCOUNTS=["${address}"]

[DOCUMENTATION]
ORG_NAME="Your organization"
ORG_LOGO="https://${shown}/logo.png"`}</pre>
              <button type="button" className="btn btn-line btn-sm" onClick={() => void recheck()}>Check again</button>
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
  const [to, setTo] = useState("");
  const [memo, setMemo] = useState("");
  const [amount, setAmount] = useState("");
  const [exchange, setExchange] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: ReactNode } | null>(null);
  const muxed = to.trim().startsWith("M");
  const needsMemo = exchange && !muxed && !memo.trim();

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsMemo) return setMsg({ ok: false, text: "Exchanges match deposits by memo. Copy the memo (or tag) from the exchange's deposit page, or untick the box if this is a personal wallet." });
    setBusy(true); setMsg(null);
    try {
      const hash = await w.run({ kind: "withdraw", to: to.trim(), amount: Number(amount), memo: memo.trim() || undefined });
      setMsg({ ok: true, text: <>Sent {amount} USDC. <a href={`https://stellar.expert/explorer/testnet/tx/${hash}`} target="_blank" rel="noreferrer">See the transaction</a>.</> });
      setAmount("");
    } catch (err) {
      setMsg({ ok: err instanceof ApprovalNeeded, text: err instanceof Error ? err.message : "Couldn't send." });
    } finally { setBusy(false); }
  };

  return (
    <form className="prize-card cashout withdraw" onSubmit={send}>
      <h2>Withdraw USDC</h2>
      <p className="muted small">To another Stellar wallet or an exchange. Lonca pays the network fee.</p>
      <label htmlFor="wd-to">Destination address</label>
      <input id="wd-to" value={to} onChange={(e) => setTo(e.target.value)} placeholder="G… or M…" spellCheck={false} autoComplete="off" className="mono" />
      <label className="check"><input type="checkbox" checked={exchange} onChange={(e) => setExchange(e.target.checked)} /> This is an exchange deposit address</label>
      {!muxed && (
        <>
          <label htmlFor="wd-memo">Memo {exchange ? <span className="req">required by exchanges</span> : <span className="muted">optional</span>}</label>
          <input id="wd-memo" value={memo} onChange={(e) => setMemo(e.target.value)} placeholder="e.g. 104839221" autoComplete="off" aria-invalid={needsMemo && !!to} />
        </>
      )}
      {muxed && <p className="muted small">An M-address carries its own sub-account, so no memo is needed.</p>}
      <label htmlFor="wd-amt">Amount</label>
      <div className="amount">
        <input id="wd-amt" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0.00" />
        <button type="button" className="btn btn-line btn-sm" onClick={() => setAmount(String(balance))}>Max</button>
      </div>
      <button className="btn btn-gold btn-block" disabled={busy || !to || !(Number(amount) > 0)}>{busy ? "Sending…" : `Send ${amount || "0"} USDC`}</button>
      {msg && <p className={msg.ok ? "form-ok" : "form-error"} role="status">{msg.text}</p>}
    </form>
  );
}

type Match = { id: number; title: string; sponsor: string; total: number; deadline: number; matched: string[] };

/** Open bounties that fit the skills on this profile. */
function ForYou({ address }: { address: string }) {
  const [data, setData] = useState<{ skills: string[]; bounties: Match[] } | null>(null);
  useEffect(() => {
    fetch(`/api/for-you?address=${address}`).then((r) => r.json()).then(setData).catch(() => setData(null));
  }, [address]);
  if (!data) return null;
  return (
    <section className="block for-you">
      <h2>Bounties for you</h2>
      {data.skills.length === 0 ? (
        <p className="muted">Add your skills to <Link className="inline-link" href="/me/profile">your profile</Link> and Lonca lists the open bounties that ask for them.</p>
      ) : data.bounties.length === 0 ? (
        <p className="muted">No open bounty asks for {data.skills.join(", ")} right now. <Link className="inline-link" href="/app">Browse all bounties</Link>.</p>
      ) : (
        <ul className="for-you-list">
          {data.bounties.map((b) => (
            <li key={b.id}>
              <Link href={`/b/${b.id}`}><strong>{b.title}</strong></Link>
              <span className="muted small">{b.sponsor} · matches {b.matched.length ? b.matched.join(", ") : "your skills"}</span>
              <b>{b.total} USDC</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** GitHub check for the faucet: a public gist with this address. One GitHub account, one Lonca address. */
export function VerifyGitHub({ address }: { address: string }) {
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
      <h2>Verify with GitHub</h2>
      {login ? (
        <p>Verified as <a className="inline-link" href={`https://github.com/${login}`} target="_blank" rel="noreferrer">@{login}</a>. Test USDC for posting is no longer capped by your network.</p>
      ) : (
        <>
          <p className="muted small">Test USDC is limited per network so nobody farms it with many accounts. Prove one GitHub account owns this address and the cap no longer applies to you.</p>
          <ol className="small gh-steps">
            <li>Create a public gist at <a className="inline-link" href="https://gist.github.com" target="_blank" rel="noreferrer">gist.github.com</a> containing your address:
              <button type="button" className="copy-line mono" onClick={() => { void navigator.clipboard.writeText(address); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : address}</button>
            </li>
            <li>Paste the gist&apos;s link below. Your GitHub account must be at least 30 days old.</li>
          </ol>
          <form onSubmit={check} className="verify-form">
            <label htmlFor="gh-gist">Gist link</label>
            <input id="gh-gist" placeholder="https://gist.github.com/you/…" value={gist} onChange={(e) => setGist(e.target.value)} required />
            <button className="btn btn-line btn-sm" disabled={busy}>{busy ? "Checking…" : "Verify"}</button>
          </form>
          {error && <p className="form-error" role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
