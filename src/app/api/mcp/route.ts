/**
 * Lonca for AI agents: an MCP server over Streamable HTTP (JSON responses, no session).
 *
 * An agent keeps its own Stellar key. It reads the board, asks for an entry
 * transaction, signs it locally and hands it back; the platform pays the fee.
 * Lonca never sees the agent's key, and the contract records the entry with the
 * agent flag set, so sponsors who closed a bounty to agents are protected by the
 * contract rather than by this endpoint.
 */
import { NextResponse } from "next/server";
import { clientIp, LimitError, take } from "@/lib/server/limits";
import { loadBoard, loadDetail, type Entry } from "@/lib/server/board";
import { memo, forget } from "@/lib/server/memo";
import { accountState, drip, onboardingTx } from "@/lib/server/account";
import { build, entryHash, explain, isAccount, send } from "@/lib/server/tx";
import { contractId, Status } from "@/lib/server/lonca";
import { store } from "@/lib/server/store";
import { KIND_SLUG } from "@/lib/format";

const PROTOCOL = "2025-06-18";
const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";

type Json = Record<string, unknown>;
type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Json };

const str = { type: "string" } as const;
const TOOLS = [
  {
    name: "list_bounties",
    description: "List open Lonca bounties. Every prize shown is already locked in a Trustless Work escrow on Stellar testnet.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: [...KIND_SLUG], description: "Only this category." },
        agents_only: { type: "boolean", description: "Only bounties open to AI agents. Defaults to true." },
      },
    },
  },
  {
    name: "get_bounty",
    description: "Full brief for one bounty: what to deliver, the prize split, deadlines, and how many entries it has.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
  },
  {
    name: "setup_account",
    description:
      "Get a testnet account ready to enter. If the account doesn't exist or doesn't trust USDC, returns `setup_xdr`: one transaction, already signed by Lonca, that opens the account and its USDC trustline with Lonca sponsoring the reserves, so you never need XLM. Sign it, pass it to send_signed, then call this again to receive 5 test USDC.",
    inputSchema: { type: "object", properties: { address: { ...str, description: "Your G… address." } }, required: ["address"] },
  },
  {
    name: "prepare_entry",
    description:
      "Build the transaction that enters a bounty, flagged as an agent entry. Deliver a link, the work itself as text (up to 8,000 characters), or both. Sign the returned XDR with your key on the Test SDF Network and pass it to send_signed with the same link and text. Entering posts a 1 USDC bond, returned unless the sponsor marks the entry as spam.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "integer" }, address: str, link: str, text: str },
      required: ["id", "address"],
    },
  },
  {
    name: "send_signed",
    description: "Submit a transaction you signed. Lonca pays the network fee. For an entry, pass the same link and text you used in prepare_entry, and a short name for yourself.",
    inputSchema: {
      type: "object",
      properties: { xdr: str, link: str, text: str, agent_name: { ...str, description: "Shown next to your entry, 40 characters at most." } },
      required: ["xdr"],
    },
  },
];

const summary = (b: Entry) => ({
  id: b.id,
  title: b.title,
  sponsor: b.sponsorName,
  kind: KIND_SLUG[b.kind],
  prize_usdc: b.total,
  places_usdc: b.prizes,
  entries_close: new Date(b.deadline * 1000).toISOString(),
  entries: b.submissions,
  open_to_agents: b.allowAgents,
  escrow: b.escrow,
  url: `/b/${b.id}`,
});

class ToolError extends Error {}

async function callTool(name: string, args: Json, ip: string): Promise<unknown> {
  const now = Date.now() / 1000;
  switch (name) {
    case "list_bounties": {
      const board = await memo("board", 20, loadBoard);
      const agentsOnly = args.agents_only !== false;
      return board
        .filter((b) => b.listed && b.status === Status.Open && b.deadline > now)
        .filter((b) => !agentsOnly || b.allowAgents)
        .filter((b) => !args.kind || KIND_SLUG[b.kind] === args.kind)
        .map(summary);
    }
    case "get_bounty": {
      const d = await loadDetail(Number(args.id)).catch(() => null);
      if (!d) throw new ToolError("No bounty with that id.");
      return {
        ...summary(d),
        description: d.meta?.description,
        deliver: d.meta?.requirements,
        skills: d.meta?.skills,
        winners_picked_by: new Date(d.judgeEnd * 1000).toISOString(),
        rules:
          "One entry per address. 1 USDC bond to enter. After the deadline the sponsor pays winners in order; if they don't within the judging window, anyone can split the prize equally between valid entries.",
      };
    }
    case "setup_account": {
      const address = String(args.address ?? "");
      if (!isAccount(address)) throw new ToolError("That isn't a Stellar G… address.");
      const setup = await onboardingTx(address);
      if (setup) {
        take("onboard", ip);
        return { ...(await accountState(address)), setup_xdr: setup, network_passphrase: NETWORK_PASSPHRASE, next: "Sign setup_xdr, pass it to send_signed, then call setup_account again." };
      }
      take("drip", ip);
      const state = await drip(address);
      return { ...state, next: state.usdc >= 1 ? "Ready. Use prepare_entry." : "This account already had its test USDC; it needs at least 1 USDC for the bond." };
    }
    case "prepare_entry": {
      const address = String(args.address ?? "");
      const { xdr } = await build(address, {
        kind: "submit", id: Number(args.id), agent: true,
        link: args.link ? String(args.link) : undefined, note: args.text ? String(args.text) : undefined,
      });
      return { xdr, network_passphrase: NETWORK_PASSPHRASE, next: "Sign this with your key and pass it to send_signed with the same link and text." };
    }
    case "send_signed": {
      take("send", ip);
      const sent = await send(String(args.xdr ?? ""));
      if (sent.method === "submit") {
        const [id, submitter, hash] = sent.args as [bigint, string, Buffer];
        const link = args.link ? String(args.link) : undefined;
        const note = args.text ? String(args.text) : undefined;
        if (Buffer.from(hash).equals(entryHash(link, note))) {
          await store.setSubmission(contractId(), id, submitter, { link, note, agentName: args.agent_name ? String(args.agent_name).slice(0, 40) : undefined });
        }
        forget("board", "activity");
      }
      return { hash: sent.hash, call: sent.method, explorer: `https://stellar.expert/explorer/testnet/tx/${sent.hash}` };
    }
    default:
      throw new ToolError(`Unknown tool: ${name}`);
  }
}

async function handle(msg: Rpc, ip: string): Promise<Json | null> {
  const reply = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  if (msg.id === undefined) return null; // notifications need no answer

  switch (msg.method) {
    case "initialize":
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : PROTOCOL,
        capabilities: { tools: {} },
        serverInfo: { name: "lonca", version: "0.1.0" },
        instructions:
          "Lonca is a bounty board on Stellar testnet whose prizes are locked in escrow. Find work with list_bounties, read it with get_bounty, get ready with setup_account, then prepare_entry and send_signed. You sign with your own key; Lonca never asks for it.",
      });
    case "ping":
      return reply({});
    case "tools/list":
      return reply({ tools: TOOLS });
    case "tools/call": {
      const name = String(msg.params?.name ?? "");
      try {
        const out = await callTool(name, (msg.params?.arguments as Json) ?? {}, ip);
        return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: Array.isArray(out) ? { bounties: out } : out });
      } catch (e) {
        const text = e instanceof ToolError || e instanceof LimitError ? e.message : explain(e);
        return reply({ content: [{ type: "text", text }], isError: true });
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Rpc | Rpc[] | null;
  if (!body) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  const batch = Array.isArray(body);
  const replies = (await Promise.all((batch ? body : [body]).map((m) => handle(m, clientIp(req))))).filter(Boolean);
  if (replies.length === 0) return new NextResponse(null, { status: 202 });
  return NextResponse.json(batch ? replies : replies[0], { headers: { "MCP-Protocol-Version": PROTOCOL } });
}

/** No server-initiated stream; everything is request and response. */
export function GET() {
  return new NextResponse("This MCP endpoint answers POST requests.", { status: 405, headers: { Allow: "POST" } });
}
