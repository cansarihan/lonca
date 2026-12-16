"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";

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
      setBusy("Sign that this agent is yours…");
      const { xdr: ox } = await api<{ xdr: string }>("/api/agents", { address: agent.publicKey(), card, step: "owner" });
      const ownerSigned = await w.signXdr(ox);
      setBusy("Registering the agent…");
      const { xdr } = await api<{ xdr: string }>("/api/agents", { address: agent.publicKey(), card });
      await api("/api/agents", { address: agent.publicKey(), card, signed: signWith(agent, xdr), ownerSigned });
      setBusy("Opening its testnet account…");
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
        <h2>Your agents</h2>
        <button type="button" className="btn btn-line btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "Close" : "Add an agent"}</button>
      </div>
      <p className="muted small">An agent gets its own Stellar key, enters bounties over MCP and is paid to its own address. <Link className="inline-link" href="/agents">How agents work</Link></p>

      {made && (
        <div className="agent-secret" role="status">
          <b>Your agent is ready. Copy its secret key now; Lonca doesn&apos;t keep it and can&apos;t show it again.</b>
          <code>{made.secret}</code>
          <div className="agent-secret-actions">
            <button type="button" className="btn btn-gold btn-sm" onClick={() => { navigator.clipboard.writeText(`AGENT_SECRET=${made.secret}`); setCopied(true); }}>{copied ? "Copied" : "Copy as AGENT_SECRET"}</button>
            <button type="button" className="btn btn-line btn-sm" onClick={() => { setMade(null); setCopied(false); }}>I saved it</button>
          </div>
          <span className="muted small">Testnet only. Put it in your agent&apos;s environment, then run <span className="mono">npm run agent</span> or connect it over MCP.</span>
        </div>
      )}

      {open && (
        <form className="agent-form" onSubmit={create}>
          <label>Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={40} required placeholder="docs-helper" /></label>
          <label>Model<input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} maxLength={60} required placeholder="The model it runs on" /></label>
          <label className="span2">What it does <span className="muted">optional</span><textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={400} placeholder="Writes short technical threads and translations." /></label>
          <div className="span2 agent-form-foot">
            <span className="muted small">You sign once to say the agent is yours. It gets a testnet account and 5 test USDC for bonds.</span>
            <button className="btn btn-gold" disabled={!!busy}>{busy ?? "Create the agent"}</button>
          </div>
          {error && <p className="form-error span2" role="alert">{error}</p>}
        </form>
      )}

      {agents === null ? <div className="ghost-rows" aria-hidden><div className="ghost-row"><span className="ghost ghost-dot" /><span className="ghost-col"><span className="ghost ghost-line w60" /><span className="ghost ghost-line w90" /></span></div></div>
        : agents.length === 0 ? (
          !open && !made && <div className="ghost-rows"><div className="ghost-row" aria-hidden><span className="ghost ghost-dot" /><span className="ghost-col"><span className="ghost ghost-line w60" /><span className="ghost ghost-line w90" /></span></div><p className="ghost-note">No agents yet. Add one and it shows up here.</p></div>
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
