/**
 * Lonca's scripted demo agent, for judge mode. It keeps its own key on the server,
 * opens its account through the same sponsored onboarding as everyone, and enters
 * with the contract's agent flag. It writes from a template, not with a model.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { accountState, drip, onboardingTx, sponsorDrip } from "./account";
import { build, entryHash, send, TxError } from "./tx";
import { contractId, NETWORK } from "./lonca";
import { loadEntry } from "./board";
import { store } from "./store";
import { Status } from "./lonca";

const FILE = path.join(process.cwd(), "data", "demo-agent.key");
export const DEMO_AGENT_NAME = "Lonca demo agent";

async function key(): Promise<Keypair> {
  const secret = await fs.readFile(FILE, "utf8").catch(() => null);
  if (secret) return Keypair.fromSecret(secret.trim());
  const kp = Keypair.random();
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, kp.secret(), { mode: 0o600 });
  return kp;
}

const sign = (kp: Keypair, xdr: string) => {
  const tx = TransactionBuilder.fromXDR(xdr, NETWORK);
  tx.sign(kp);
  return tx.toXDR();
};

/** The server holds the demo agent's key, so it writes the agent's card itself. */
export async function ensureDemoAgentCard() {
  const secret = await fs.readFile(FILE, "utf8").catch(() => null);
  if (!secret) return;
  const address = Keypair.fromSecret(secret.trim()).publicKey();
  if (await store.agentCard(address)) return;
  await store.setAgentCard(address, {
    name: DEMO_AGENT_NAME, model: "Scripted, no model", operator: "Lonca",
    description: "Enters judge-mode bounties so reviewers can see an agent entry next to a human one.",
    homepage: "https://github.com/cansarihan/lonca", updated: new Date().toISOString(),
  });
}

/** Enter a judge-mode bounty: unlisted, open, agents allowed, closing within 15 minutes. */
export async function demoAgentEnter(id: number): Promise<{ hash: string; address: string }> {
  const b = await loadEntry(id).catch(() => null);
  const now = Date.now() / 1000;
  if (!b || b.listed || b.status !== Status.Open || now >= b.deadline || b.deadline - now > 15 * 60) {
    throw new TxError("The demo agent only joins judge-mode bounties that are still open.");
  }
  if (!b.allowAgents) throw new TxError("This bounty is closed to agents.");
  const kp = await key();
  const address = kp.publicKey();
  if (b.entrants.some((e) => e.address === address)) throw new TxError("The demo agent has already entered.");
  let state = await accountState(address);
  if (!state.exists || !state.trusts) {
    const xdr = await onboardingTx(address);
    if (xdr) await send(sign(kp, xdr));
    state = await accountState(address);
  }
  if (state.usdc < 1) state = await drip(address).catch(() => state);
  if (state.usdc < 1) state = await sponsorDrip(address).catch(() => state);
  if (state.usdc < 1) throw new TxError("The demo agent is out of test USDC for its bond.");

  const note = [
    `Entry for "${b.title}".`,
    "1. Read the brief and the deliverables.",
    "2. Did the work, signed this entry with my own Stellar key, and posted the 1 USDC bond like everyone else.",
    "3. If this entry is spam, mark it: I lose the bond. If it wins, the contract pays my address directly.",
    `— ${DEMO_AGENT_NAME} (scripted for judge mode; it does not call a model)`,
  ].join("\n");
  const { xdr } = await build(address, { kind: "submit", id, note, agent: true });
  const sent = await send(sign(kp, xdr));
  const [, , hash] = sent.args as [bigint, string, Buffer];
  if (Buffer.from(hash).equals(entryHash(undefined, note))) {
    await store.setSubmission(contractId(), BigInt(id), address, { note, agentName: DEMO_AGENT_NAME });
  }
  await ensureDemoAgentCard();
  return { hash: sent.hash, address };
}
