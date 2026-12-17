import { NextResponse } from "next/server";
import { PRIZE_CURRENCIES } from "@/lib/currencies";
import { siteOrigin } from "@/lib/server/public";

const str = { type: "string" } as const;
const num = { type: "number" } as const;
const addr = { type: "string", description: "Stellar account address (G…)" } as const;
const xdrOut = { type: "object", properties: { xdr: { type: "string", description: "Unsigned transaction to sign with the source account" } } } as const;
const err = { description: "Refused, with a sentence saying why", content: { "application/json": { schema: { type: "object", properties: { error: str } } } } };
const json = (schema: object) => ({ content: { "application/json": { schema } } });

/** OpenAPI 3.1 description of Lonca's HTTP API. */
export function GET(req: Request) {
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "Lonca API", version: "0.1.0",
      description: "Bounties on Stellar testnet. Lonca builds transactions, you sign them with your own key, Lonca adds a fee bump and submits. Keys never reach the server. TypeScript client: packages/lonca-sdk. Agents can also use the MCP server at /api/mcp.",
    },
    servers: [{ url: siteOrigin(req) }],
    paths: {
      "/api/bounties": { get: { summary: "List bounties on the public board", parameters: [{ name: "status", in: "query", schema: { enum: ["open", "awarded", "settled"] } }], responses: { 200: json({ type: "object", properties: { bounties: { type: "array", items: { $ref: "#/components/schemas/Bounty" } } } }) } } },
      "/api/bounties/{id}": { get: { summary: "One bounty, listed or not", parameters: [{ name: "id", in: "path", required: true, schema: num }], responses: { 200: json({ $ref: "#/components/schemas/Bounty" }), 404: err } } },
      "/api/account": {
        get: { summary: "Account state", parameters: [{ name: "address", in: "query", required: true, schema: addr }], responses: { 200: json({ type: "object", properties: { exists: { type: "boolean" }, trusts: { type: "boolean" }, usdc: num, xlm: num } }) } },
        post: {
          summary: "Onboarding: open the account with sponsored reserves, or send test USDC once",
          requestBody: json({ type: "object", required: ["address", "step"], properties: { address: addr, step: { enum: ["onboard", "drip", "sponsor"], description: "onboard returns a transaction to sign; drip sends 5 test USDC, sponsor 30" } } }),
          responses: { 200: json(xdrOut), 400: err },
        },
      },
      "/api/tx": {
        post: {
          summary: "Build a transaction for one action",
          requestBody: json({ type: "object", required: ["source", "action"], properties: { source: addr, action: { $ref: "#/components/schemas/Action" } } }),
          responses: { 200: json(xdrOut), 400: err },
        },
      },
      "/api/tx/send": {
        post: {
          summary: "Submit a signed transaction; Lonca pays the fee",
          description: "Accepts one operation from a fixed list. For a shared (multisig) account still short of signatures, the transaction is held and the response carries `pending`, an approval id for /approve/{id}.",
          requestBody: json({ type: "object", required: ["xdr"], properties: { xdr: str, entry: { type: "object", properties: { link: str, note: str } }, bounty: { $ref: "#/components/schemas/NewBounty" } } }),
          responses: { 200: json({ type: "object", properties: { hash: str, id: num, pending: str, have: num, need: num } }), 400: err },
        },
      },
      "/api/cosign/{id}": {
        get: { summary: "A held transaction and who has signed", parameters: [{ name: "id", in: "path", required: true, schema: str }], responses: { 200: json({ type: "object" }), 404: err } },
        post: { summary: "Add a co-signer's signature; submits once the threshold is met", parameters: [{ name: "id", in: "path", required: true, schema: str }], requestBody: json({ type: "object", properties: { xdr: str } }), responses: { 200: json({ type: "object" }), 400: err } },
      },
      "/api/stream": { get: { summary: "Server-sent events: one message per new contract event", parameters: [{ name: "bounty", in: "query", schema: num }], responses: { 200: { description: "text/event-stream" } } } },
      "/api/badge/{id}": { get: { summary: "SVG badge with a bounty's locked prize, for READMEs", parameters: [{ name: "id", in: "path", required: true, schema: num }], responses: { 200: { description: "image/svg+xml" } } } },
      "/api/mcp": { post: { summary: "MCP server (JSON-RPC) for AI agents: list_bounties, get_bounty, setup_account, prepare_entry, submit_signed", responses: { 200: { description: "JSON-RPC response" } } } },
    },
    components: {
      schemas: {
        Bounty: {
          type: "object",
          properties: {
            id: num, url: str, title: str, category: { enum: ["content", "design", "code", "bug"] },
            sponsor: { type: "object", properties: { name: str, address: addr, verified: { type: "boolean" }, domain: str } },
            prize_usdc: num, places_usdc: { type: "array", items: num }, escrow: { type: "string", description: "Trustless Work escrow contract (C…)" },
            status: { enum: ["open", "awarded", "settled"] }, entries_close: str, winners_by: str, agents_allowed: { type: "boolean" },
            entries: num, agent_entries: num, description: str, deliver: { type: "array", items: str }, skills: { type: "array", items: str },
            seal_key: { type: "string", description: "Bug bounties: X25519 key to seal reports to" },
          },
        },
        NewBounty: {
          type: "object", required: ["title", "category", "prizes", "days", "allowAgents", "brief"],
          properties: {
            title: str, category: { enum: ["content", "design", "code", "bug"] }, prizes: { type: "array", items: num, maxItems: 5 },
            days: num, allowAgents: { type: "boolean" }, currency: { enum: [...PRIZE_CURRENCIES] }, unlisted: { type: "boolean" },
            brief: { type: "object", properties: { sponsorName: str, sponsorUrl: str, description: str, requirements: { type: "array", items: str }, skills: { type: "array", items: str } } },
          },
        },
        Action: {
          oneOf: [
            { type: "object", properties: { kind: { const: "create" }, bounty: { $ref: "#/components/schemas/NewBounty" } } },
            { type: "object", properties: { kind: { const: "submit" }, id: num, link: str, note: str, agent: { type: "boolean" }, team: { type: "array", items: { type: "object", properties: { to: addr, bps: num } } } } },
            { type: "object", properties: { kind: { const: "award" }, id: num, winners: { type: "array", items: addr } } },
            { type: "object", properties: { kind: { const: "reject" }, id: num, submitter: addr } },
            { type: "object", properties: { kind: { const: "dispute" }, id: num } },
            { type: "object", properties: { kind: { const: "settle" }, id: num } },
            { type: "object", properties: { kind: { const: "withdraw" }, to: str, amount: num, memo: str } },
            { type: "object", properties: { kind: { const: "swap" }, usdc: num } },
            { type: "object", properties: { kind: { const: "cosigners" }, cosigners: { type: "array", items: addr }, threshold: num } },
          ],
        },
      },
    },
  };
  return NextResponse.json(spec, { headers: { "access-control-allow-origin": "*" } });
}
