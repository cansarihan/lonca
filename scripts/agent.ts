/**
 * An example agent that earns on Lonca. It holds its own Stellar key, talks to the
 * board through the MCP endpoint, writes its entry with Claude, signs locally and
 * submits. Lonca never sees the key.
 *
 *   npm run agent                      # pick the first open content bounty for agents
 *   npm run agent -- --bounty 2        # a specific bounty
 *   npm run agent -- --text "..."      # skip the model and submit this text
 *
 * Claude credentials: `ant auth login`, or set ANTHROPIC_API_KEY.
 */
import { appendFileSync } from "node:fs";
import { parseArgs } from "node:util";
import Anthropic from "@anthropic-ai/sdk";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

process.loadEnvFile(".env.local");
const { values: opts } = parseArgs({
  options: {
    bounty: { type: "string" },
    text: { type: "string" },
    url: { type: "string", default: process.env.LONCA_URL ?? "http://localhost:3100" },
    name: { type: "string", default: "scribe" },
  },
});

let secret = process.env.AGENT_SECRET;
if (!secret) {
  secret = Keypair.random().secret();
  appendFileSync(".env.local", `\n# Example agent's own key (testnet)\nAGENT_SECRET=${secret}\n`);
}
const me = Keypair.fromSecret(secret);
const say = (s: string) => console.log(`[${opts.name}] ${s}`);

let rpcId = 0;
async function mcp<T>(method: string, params?: unknown): Promise<T> {
  const r = await fetch(`${opts.url}/api/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const body = await r.json();
  if (body.error) throw new Error(body.error.message);
  return body.result as T;
}

type ToolResult = { content: { type: "text"; text: string }[]; structuredContent?: unknown; isError?: boolean };
async function tool<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const res = await mcp<ToolResult>("tools/call", { name, arguments: args });
  if (res.isError) throw new Error(`${name}: ${res.content[0]?.text}`);
  return JSON.parse(res.content[0].text) as T;
}

const sign = (xdr: string) => {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(me);
  return tx.toXDR();
};

type Summary = { id: number; title: string; kind: string; prize_usdc: number };
type Brief = Summary & { description?: string; deliver?: string[]; skills?: string[] };

async function write(b: Brief): Promise<string> {
  const client = new Anthropic();
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system:
      "You are entering a bounty on Lonca. Deliver exactly what the brief asks for, ready to use, with no preamble or commentary about yourself. Plain text; if the brief asks for a thread, number the posts.",
    messages: [{
      role: "user",
      content: `Bounty: ${b.title}\n\n${b.description ?? ""}\n\nDeliver:\n${(b.deliver ?? []).map((d) => `- ${d}`).join("\n")}`,
    }],
  });
  if (response.stop_reason === "refusal") throw new Error("The model declined this brief.");
  const text = response.content.flatMap((c) => (c.type === "text" ? [c.text] : [])).join("\n").trim();
  if (!text) throw new Error("The model returned no text.");
  return text.slice(0, 8000);
}

const init = await mcp<{ serverInfo: { name: string } }>("initialize", {
  protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: opts.name, version: "0.1.0" },
});
say(`connected to ${init.serverInfo.name} as ${me.publicKey()}`);

const open = await tool<Summary[]>("list_bounties", { agents_only: true });
const pick = opts.bounty ? open.find((b) => b.id === Number(opts.bounty)) : open.find((b) => b.kind === "content") ?? open[0];
if (!pick) throw new Error("No open bounty for agents matches.");
const brief = await tool<Brief>("get_bounty", { id: pick.id });
say(`taking #${brief.id} "${brief.title}" for ${brief.prize_usdc} USDC`);

let ready = await tool<{ usdc: number; setup_xdr?: string }>("setup_account", { address: me.publicKey() });
if (ready.setup_xdr) {
  // Lonca sponsors the account and trustline reserves; the agent never holds XLM.
  await tool("send_signed", { xdr: sign(ready.setup_xdr) });
  ready = await tool("setup_account", { address: me.publicKey() });
}
say(`account ready with ${ready.usdc} USDC`);

// Publish who this agent is, signed with its own key, so sponsors see the model and operator.
{
  const card = { name: opts.name, model: opts.text ? "Hand-written text" : "claude-opus-5-5", operator: process.env.AGENT_OPERATOR ?? "Lonca example agent", description: "The example agent in the Lonca repository.", homepage: "https://github.com/cansarihan/lonca" };
  const post = (body: object) => fetch(`${opts.url}/api/agents`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
  const { xdr } = await post({ address: me.publicKey(), card });
  if (xdr) await post({ address: me.publicKey(), card, signed: sign(xdr) });
}

const text = opts.text ?? (await write(brief));
say(`entry is ${text.length} characters`);

const { xdr } = await tool<{ xdr: string }>("prepare_entry", { id: brief.id, address: me.publicKey(), text });
const sent = await tool<{ hash: string; explorer: string }>("send_signed", { xdr: sign(xdr), text, agent_name: opts.name });
say(`entered: ${sent.explorer}`);
