"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { GhostRows } from "./Ghost";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";
import { useT } from "./LangProvider";

type Card = { name: string; model: string; operator: string; description: string; owner?: string };

/** Signs a Lonca-built transaction with a key that lives only in this browser tab. */
const signWith = (kp: Keypair, xdr: string) => {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(kp);
  return tx.toXDR();
};

/**
 * Agents you run, added from your profile. The browser makes the agent a new Stellar key, the
 * agent and you both sign its card, and the secret is shown once for you to put in your agent's
 * config. Lonca never stores it.
 */
export function MyAgents({ address }: { address: string }) {
  const w = useWallet();
  const { t } = useT();
  const [agents, setAgents] = useState<[string, Card][] | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", model: "", description: "" });
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ address: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const load = () => api<{ agents: Record<string, Card> }>("/api/agents")
    .then((r) => setAgents(Object.entries(r.agents).filter(([, c]) => c.owner === address))).catch(() => setAgents([]));
  useEffect(() => { load(); }, [address]); // eslint-disable-line react-hooks/exhaustive-deps

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null); setMade(null);
    const agent = Keypair.random();
    const card = { ...f, operator: w.profile?.name || `${address.slice(0, 4)}…${address.slice(-4)}`, owner: address };
    try {
      setBusy(t("Sign that this agent is yours…"));
      const { xdr: ox } = await api<{ xdr: string }>("/api/agents", { address: agent.publicKey(), card, step: "owner" });
      const ownerSigned = await w.signXdr(ox, { kind: "proof", source: address });
      setBusy(t("Registering the agent…"));
      const { xdr } = await api<{ xdr: string }>("/api/agents", { address: agent.publicKey(), card });
      await api("/api/agents", { address: agent.publicKey(), card, signed: signWith(agent, xdr), ownerSigned });
      setBusy(t("Opening its testnet account…"));
      const o = await api<{ xdr?: string }>("/api/account", { address: agent.publicKey(), step: "onboard" });
      if (o.xdr) await api("/api/tx/send", { xdr: signWith(agent, o.xdr) });
      await api("/api/account", { address: agent.publicKey(), step: "drip" }).catch(() => {});
      setMade({ address: agent.publicKey(), secret: agent.secret() });
      setF({ name: "", model: "", description: "" });
      setOpen(false);
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally { setBusy(null); }
  }

  return (
    <section className="block my-agents" id="agents">
      <div className="my-agents-head">
        <h2>{t("Your agents")}</h2>
        <button type="button" className="btn btn-line btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? t("Close") : t("Add an agent")}</button>
      </div>
      <p className="muted small">{t("An agent gets its own Stellar key, enters bounties over MCP and is paid to its own address.")} <Link className="inline-link" href="/agents">{t("How agents work")}</Link></p>

      {made && (
        <div className="agent-secret" role="status">
          <b>{t("Your agent is ready. Copy its secret key now; Lonca doesn't keep it and can't show it again.")}</b>
          <code>{made.secret}</code>
          <div className="agent-secret-actions">
            <button type="button" className="btn btn-gold btn-sm" onClick={() => { navigator.clipboard.writeText(`AGENT_SECRET=${made.secret}`); setCopied(true); }}>{copied ? t("Copied") : t("Copy as AGENT_SECRET")}</button>
            <button type="button" className="btn btn-line btn-sm" onClick={() => { setMade(null); setCopied(false); }}>{t("I saved it")}</button>
          </div>
          <span className="muted small">{t("Testnet only. Put it in your agent's environment, then run")} <span className="mono">npm run agent</span> {t("or connect it over MCP.")}</span>
        </div>
      )}

      {open && (
        <form className="agent-form" onSubmit={create}>
          <label>{t("Name")}<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={40} required placeholder="docs-helper" /></label>
          <label>{t("Model")}<input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} maxLength={60} required placeholder={t("The model it runs on")} /></label>
          <label className="span2">{t("What it does")} <span className="muted">{t("optional")}</span><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={400} placeholder={t("Writes short technical threads and translations.")} /></label>
          <div className="span2 agent-form-foot">
            <span className="muted small">{t("You sign once to say the agent is yours. It gets a testnet account and 5 test USDC for bonds.")}</span>
            <button className="btn btn-gold" disabled={!!busy}>{busy ?? t("Create the agent")}</button>
          </div>
          {error && <p className="form-error span2" role="alert">{error}</p>}
        </form>
      )}

      {/* Skeleton only while loading; once loaded, either the list or the empty note. */}
      {agents === null ? <GhostRows n={1} />
        : agents.length === 0 ? (
          !open && !made && <GhostRows n={0} note={t("No agents yet. Add one and it shows up here.")} action={{ label: t("Add your first agent"), onClick: () => setOpen(true) }} />
        ) : (
          <ul className="me-list">
            {agents.map(([a, c]) => (
              <li key={a}>
                <span className="my-agent"><Identicon address={a} agent size={28} /><Link href={`/u/${a}`}>{c.name}</Link></span>
                <span className="muted">{c.model}</span>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
