/** Everything the bounty board shows, read from the contract and its events. */
import { rpc, scValToNative, xdr } from "@stellar/stellar-sdk";
import { contractId, fromUnits, Kind, lonca, RPC_URL, Status, type Bounty, type LoncaClient, type Submission, type Win } from "./lonca";
import { store, type BountyMeta, type SubmissionMeta } from "./store";

/** Trustless Work keeps 0.3% of every release. */
export const TW_FEE = 0.003;

export type Entry = {
  id: number;
  title: string;
  kind: Kind;
  sponsor: string;
  sponsorName: string;
  sponsorUrl?: string;
  escrow: string;
  prizes: number[];
  total: number;
  deadline: number;
  judgeEnd: number;
  allowAgents: boolean;
  status: Status;
  submissions: number;
  agentSubmissions: number;
  entrants: { address: string; agent: boolean }[];
  meta?: BountyMeta;
};

export type Activity = {
  kind: "created" | "submitted" | "paid" | "rejected" | "closed";
  id: number;
  who?: string;
  amount?: number;
  rank?: number;
  agent?: boolean;
  at: number;
  tx: string;
};

let client: Promise<LoncaClient> | null = null;
const c = () => (client ??= lonca());

async function view<T>(method: string, args?: Record<string, unknown>): Promise<T> {
  return (await (await c())[method](args)).result as T;
}

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export async function loadEntry(id: number): Promise<Entry> {
  const cid = contractId();
  const [b, meta] = await Promise.all([view<Bounty>("bounty", { id: BigInt(id) }), store.bounty(cid, id)]);
  const subs = await Promise.all(
    b.submitters.map((s) => view<Submission | undefined>("submission", { id: BigInt(id), submitter: s })),
  );
  const prizes = b.prizes.map(fromUnits);
  return {
    id,
    title: b.title,
    kind: b.kind,
    sponsor: b.sponsor,
    sponsorName: meta?.sponsorName ?? short(b.sponsor),
    sponsorUrl: meta?.sponsorUrl,
    escrow: b.escrow,
    prizes,
    total: prizes.reduce((a, p) => a + p, 0),
    deadline: Number(b.deadline),
    judgeEnd: Number(b.judge_end),
    allowAgents: b.allow_agents,
    status: b.status,
    submissions: subs.length,
    agentSubmissions: subs.filter((s) => s?.agent).length,
    entrants: b.submitters.map((address, i) => ({ address, agent: Boolean(subs[i]?.agent) })),
    meta,
  };
}

export async function loadBoard(): Promise<Entry[]> {
  const count = Number(await view<bigint>("count"));
  const ids = Array.from({ length: count }, (_, i) => i + 1);
  return Promise.all(ids.map(loadEntry));
}

export type Detail = Entry & {
  entries: { address: string; submission: Submission; meta?: SubmissionMeta; win?: Win }[];
};

export async function loadDetail(id: number): Promise<Detail> {
  const e = await loadEntry(id);
  const b = await view<Bounty>("bounty", { id: BigInt(id) });
  const entries = await Promise.all(
    b.submitters.map(async (address) => ({
      address,
      submission: (await view<Submission>("submission", { id: BigInt(id), submitter: address }))!,
      meta: await store.submission(contractId(), id, address),
      win: ((await view<Win[]>("wins", { of: address })) ?? []).find((w) => Number(w.bounty) === id),
    })),
  );
  return { ...e, entries };
}

/** Recent contract events, newest first. The RPC keeps about a week of history. */
export async function loadActivity(limit = 40): Promise<Activity[]> {
  const server = new rpc.Server(RPC_URL);
  const latest = (await server.getLatestLedger()).sequence;
  const filters: rpc.Api.EventFilter[] = [
    { type: "contract", contractIds: [contractId()], topics: [[xdr.ScVal.scvSymbol("lonca").toXDR("base64"), "*", "*"]] },
  ];
  // The node scans a bounded ledger range per request, so walk the cursor forward.
  const events: rpc.Api.EventResponse[] = [];
  let page = await server.getEvents({ startLedger: Math.max(latest - 120_000, 1), filters, limit: 200 });
  for (let i = 0; i < 40; i++) {
    events.push(...page.events);
    if (!page.cursor || page.latestLedger <= 0) break;
    const next = await server.getEvents({ cursor: page.cursor, filters, limit: 200 });
    if (next.cursor === page.cursor && next.events.length === 0) break;
    page = next;
    if (page.events.length === 0 && i > 0 && page.cursor === undefined) break;
  }
  const res = { events };
  const out: Activity[] = [];
  for (const ev of res.events) {
    const [, name, id] = ev.topic.map((t) => scValToNative(t));
    const v = scValToNative(ev.value) as Record<string, unknown>;
    const base = { id: Number(id), at: Date.parse(ev.ledgerClosedAt) / 1000, tx: ev.txHash ?? "" };
    switch (String(name)) {
      case "created":
        out.push({ ...base, kind: "created", who: String(v.sponsor), amount: fromUnits(v.total as bigint) });
        break;
      case "submitted":
        out.push({ ...base, kind: "submitted", who: String(v.submitter), agent: Boolean(v.agent) });
        break;
      case "paid":
        out.push({ ...base, kind: "paid", who: String(v.to), amount: fromUnits(v.amount as bigint), rank: Number(v.rank) });
        break;
      case "rejected":
        out.push({ ...base, kind: "rejected", who: String(v.submitter) });
        break;
      case "closed":
        out.push({ ...base, kind: "closed" });
        break;
    }
  }
  return out.reverse().slice(0, limit);
}

export function totals(board: Entry[], activity: Activity[]) {
  const open = board.filter((b) => b.status === Status.Open);
  return {
    locked: open.reduce((s, b) => s + b.total, 0),
    open: open.length,
    paid: activity.filter((a) => a.kind === "paid").reduce((s, a) => s + (a.amount ?? 0), 0),
    builders: new Set(activity.filter((a) => a.kind === "submitted").map((a) => a.who)).size,
  };
}
