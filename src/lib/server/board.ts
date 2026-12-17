/** Everything the bounty board shows, read from the contract and its events. */
import { promises as fs } from "node:fs";
import path from "node:path";
import { verifiedSponsor } from "./sep1";
import { Address, BASE_FEE, Contract as StellarContract, rpc, scValToNative, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import { contractId, fromUnits, Kind, lonca, NETWORK, RPC_URL, Status, throttled, USDC_SAC, type Bounty, type FiatQuote, type LoncaClient, type Submission, type Win } from "./lonca";
import { store, type BountyMeta, type SubmissionMeta } from "./store";

/** Trustless Work keeps 0.3% of every release. */
export const TW_FEE = 0.003;

export type Entry = {
  id: number;
  /** On the board and in the public lists: it has a stored brief and wasn't posted unlisted. */
  listed: boolean;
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
  /** Logo for a verified sponsor; a name alone proves nothing. */
  verified?: string;
  /** Domain that vouches for the sponsor account through SEP-1 (stellar.toml). */
  domain?: string;
  /** The prize as set in a local currency, and when Reflector priced it. */
  quote?: { currency: string; local: number[]; at: number };
  /** Appeals waiting for the arbiter, and whether the escrow shows a dispute. */
  disputes: number;
  meta?: BountyMeta;
};

/** Sponsors verified by hand. Everyone else, Lonca included, verifies through SEP-1. */
const VERIFIED: Record<string, string> = {
  GDQLYY4NXB2AYAQP3W3ME2EPPOUQEHJJWHJI2PJ3ZHILLOQVLUWLIJ3Z: "/sponsors/payper.svg",
};

export type Activity = {
  kind: "created" | "submitted" | "paid" | "rejected" | "disputed" | "resolved" | "closed" | "withdrawn" | "extended";
  id: number;
  who?: string;
  amount?: number;
  rank?: number;
  agent?: boolean;
  overturned?: boolean;
  /** New deadline, on an extension. */
  deadline?: number;
  at: number;
  ledger?: number;
  tx: string;
};

let client: Promise<LoncaClient> | null = null;
const c = () => (client ??= lonca());

async function view<T>(method: string, args?: Record<string, unknown>): Promise<T> {
  const client = await c();
  return throttled(async () => (await client[method](args)).result as T);
}

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export async function loadEntry(id: number): Promise<Entry> {
  const cid = contractId();
  const [b, meta, site] = await Promise.all([view<Bounty>("bounty", { id: BigInt(id) }), store.bounty(cid, id), store.site()]);
  const o = site.sponsors?.[b.sponsor];
  const subs = await Promise.all(
    b.submitters.map((s) => view<Submission | undefined>("submission", { id: BigInt(id), submitter: s })),
  );
  const prizes = b.prizes.map(fromUnits);
  const [sep1, q] = await Promise.all([
    verifiedSponsor(b.sponsor),
    b.fiat ? view<FiatQuote | undefined>("quote", { id: BigInt(id) }) : Promise.resolve(undefined),
  ]);
  return {
    id,
    title: b.title,
    kind: b.kind,
    sponsor: b.sponsor,
    sponsorName: o?.name || meta?.sponsorName || short(b.sponsor),
    sponsorUrl: o?.url || meta?.sponsorUrl,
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
    // An admin can vouch for a sponsor (with or without a logo) or take a badge away.
    verified: o?.verified === false ? undefined : o?.verified ? o.logo ?? VERIFIED[b.sponsor] ?? "" : VERIFIED[b.sponsor] ?? (sep1 ? sep1.logo ?? "" : undefined),
    domain: sep1?.domain,
    quote: q ? { currency: String(q.currency), local: q.local.map(fromUnits), at: Number(q.at) } : undefined,
    disputes: Number(b.disputes ?? 0),
    meta,
    listed: Boolean(meta && !meta.unlisted),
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
  // A place recorded by `award` shows as won even before its payout transaction lands.
  for (const x of entries) {
    if (!x.win && x.submission.prize > 0n) x.win = { bounty: BigInt(id), rank: x.submission.rank, amount: x.submission.prize };
    if (!x.win && b.status === Status.Settled && !x.submission.rejected && b.share > 0n) x.win = { bounty: BigInt(id), rank: 0, amount: b.share };
  }
  return { ...e, entries };
}

function parseEvent(ev: rpc.Api.EventResponse): Activity | null {
  const [, name, id] = ev.topic.map((t) => scValToNative(t));
  const v = scValToNative(ev.value) as Record<string, unknown>;
  const base = { id: Number(id), at: Date.parse(ev.ledgerClosedAt) / 1000, ledger: ev.ledger, tx: ev.txHash ?? "" };
  switch (String(name)) {
    case "created": return { ...base, kind: "created", who: String(v.sponsor), amount: fromUnits(v.total as bigint) };
    case "submitted": return { ...base, kind: "submitted", who: String(v.submitter), agent: Boolean(v.agent) };
    case "paid": return { ...base, kind: "paid", who: String(v.to), amount: fromUnits(v.amount as bigint), rank: Number(v.rank) };
    case "rejected": return { ...base, kind: "rejected", who: String(v.submitter) };
    case "disputed": return { ...base, kind: "disputed", who: String(v.submitter) };
    case "resolved": return { ...base, kind: "resolved", who: String(v.submitter), overturned: Boolean(v.overturned) };
    case "closed": return { ...base, kind: "closed" };
    case "withdrawn": return { ...base, kind: "withdrawn", who: String(v.submitter) };
    case "extended": return { ...base, kind: "extended", deadline: Number(v.deadline) };
    default: return null;
  }
}

/**
 * Every Lonca event, oldest first, from a local archive that is topped up from the RPC.
 * The RPC only keeps about a week, so without the archive a bounty's history would
 * disappear while it is still being judged. Events are append-only facts from the chain;
 * the archive only saves re-reading them.
 */
type Archive = { contract: string; ledger: number; events: (Activity & { key: string })[] };
const ARCHIVE = () => path.join(process.cwd(), "data", `events-${contractId()}.json`);
let syncing: Promise<Archive | null> | null = null;
let lastSync = 0;

async function readArchive(): Promise<Archive> {
  try {
    return JSON.parse(await fs.readFile(ARCHIVE(), "utf8")) as Archive;
  } catch {
    return { contract: contractId(), ledger: 0, events: [] };
  }
}

async function sync(): Promise<Archive> {
  const arch = await readArchive();
  const server = new rpc.Server(RPC_URL);
  const latest = (await server.getLatestLedger()).sequence;
  const filters: rpc.Api.EventFilter[] = [{ type: "contract", contractIds: [contractId()], topics: [[sym("lonca"), "*", "*"]] }];
  // The RPC refuses a start ledger older than its retention, so never ask for one.
  const start = Math.max(arch.ledger + 1, latest - 110_000, 1);
  const seen = new Set(arch.events.map((e) => e.key));
  let page = await server.getEvents({ startLedger: start, filters, limit: 200 });
  for (let i = 0; i < 60; i++) {
    for (const ev of page.events) {
      if (seen.has(ev.id)) continue;
      const a = parseEvent(ev);
      if (a) { arch.events.push({ ...a, key: ev.id }); seen.add(ev.id); }
    }
    // The node scans a bounded range per request and may return no events with a new
    // cursor, so keep walking until the cursor stops moving.
    if (!page.cursor) break;
    const next = await server.getEvents({ cursor: page.cursor, filters, limit: 200 });
    if (next.cursor === page.cursor && next.events.length === 0) break;
    page = next;
  }
  arch.ledger = Math.max(arch.ledger, page.latestLedger || latest);
  arch.events.sort((x, y) => (x.ledger ?? 0) - (y.ledger ?? 0) || x.key.localeCompare(y.key));
  await fs.mkdir(path.dirname(ARCHIVE()), { recursive: true });
  await fs.writeFile(ARCHIVE() + ".tmp", JSON.stringify(arch));
  await fs.rename(ARCHIVE() + ".tmp", ARCHIVE());
  return arch;
}

/**
 * The archive on disk, synced with the RPC at most every few seconds. Readers don't wait for a
 * sync: they get what is on disk while one runs in the background. Only an empty archive waits.
 */
async function events(): Promise<Activity[]> {
  if (Date.now() - lastSync >= 4000 && !syncing) {
    syncing = sync().catch((e) => { console.error("event sync failed", e); return null; }).finally(() => { syncing = null; lastSync = Date.now(); });
  }
  const onDisk = await readArchive();
  if (onDisk.events.length || !syncing) return onDisk.events;
  return (await syncing)?.events ?? onDisk.events;
}

const sym = (s: string) => xdr.ScVal.scvSymbol(s).toXDR("base64");

/** Recent contract events across all bounties, newest first. */
export async function loadActivity(limit = 40): Promise<Activity[]> {
  return (await events()).slice(-limit).reverse();
}

/** Every event one bounty emitted, oldest first: the bounty's history on chain. */
export async function loadHistory(id: number): Promise<Activity[]> {
  return (await events()).filter((e) => e.id === id);
}

/** All events, oldest first, for stats. */
export async function loadEvents(): Promise<Activity[]> {
  return events();
}

/** Headline numbers for what the board shows: listed bounties and their events. */
/**
 * Headline numbers. "Open" and "locked" count the public board; "paid" and "builders"
 * count everything the contract has done, since a payout is a payout whether or not the
 * bounty was listed. `events` must be the full archive, not a recent slice.
 */
export function totals(all: Entry[], events: Activity[]) {
  const open = all.filter((b) => b.listed && b.status === Status.Open);
  return {
    locked: open.reduce((s, b) => s + b.total, 0),
    open: open.length,
    paid: events.filter((a) => a.kind === "paid").reduce((s, a) => s + (a.amount ?? 0), 0),
    builders: new Set(events.filter((a) => a.kind === "submitted").map((a) => a.who)).size,
  };
}

export type Mine = {
  wins: { id: number; title: string; rank: number; amount: number }[];
  entries: { id: number; title: string; status: Status; deadline: number; rejected: boolean }[];
  posted: { id: number; title: string; status: Status; total: number; submissions: number }[];
};

/** Everything an address has done on Lonca: what it won, entered and posted. */
export async function loadMine(address: string, board: Entry[]): Promise<Mine> {
  const titles = new Map(board.map((b) => [b.id, b.title]));
  const wins = ((await view<Win[]>("wins", { of: address })) ?? []).map((w) => ({
    id: Number(w.bounty), title: titles.get(Number(w.bounty)) ?? `#${w.bounty}`, rank: w.rank, amount: fromUnits(w.amount),
  }));
  const entered = board.filter((b) => b.entrants.some((e) => e.address === address));
  const entries = await Promise.all(entered.map(async (b) => ({
    id: b.id, title: b.title, status: b.status, deadline: b.deadline,
    rejected: Boolean((await view<Submission>("submission", { id: BigInt(b.id), submitter: address }))?.rejected),
  })));
  const posted = board.filter((b) => b.sponsor === address).map((b) => ({ id: b.id, title: b.title, status: b.status, total: b.total, submissions: b.submissions }));
  return { wins, entries, posted };
}

export type SponsorBounty = {
  id: number; title: string; status: number; total: number; deadline: number; judgeEnd: number;
  entries: number; agents: number; spam: number; disputes: number; paid: number; winners: number; listed: boolean;
};

/** A sponsor's bounties with what each one attracted and paid, read from the contract. */
export async function loadSponsor(address: string, board: Entry[]): Promise<SponsorBounty[]> {
  const mine = board.filter((b) => b.sponsor === address).sort((a, b) => b.id - a.id);
  return Promise.all(mine.map(async (b) => {
    const d = await loadDetail(b.id);
    const wins = d.entries.map((e) => e.win).filter((w): w is Win => Boolean(w));
    return {
      id: b.id, title: b.title, status: b.status, total: b.total, deadline: b.deadline, judgeEnd: b.judgeEnd,
      entries: d.entries.length, agents: d.entries.filter((e) => e.submission.agent).length,
      spam: d.entries.filter((e) => e.submission.rejected).length, disputes: b.disputes,
      paid: wins.reduce((s, w) => s + fromUnits(w.amount), 0), winners: wins.length, listed: b.listed,
    };
  }));
}

/** USDC the escrow holds right now, read from the token contract, not from Lonca's records. */
export async function escrowBalance(escrow: string): Promise<number | null> {
  const server = new rpc.Server(RPC_URL);
  const source = await server.getAccount(PROBE_ACCOUNT).catch(() => null);
  if (!source) return null;
  const tx = new TransactionBuilder(source, { fee: BASE_FEE, networkPassphrase: NETWORK })
    .addOperation(new StellarContract(USDC_SAC).call("balance", new Address(escrow).toScVal()))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) return null;
  return fromUnits(scValToNative(sim.result.retval) as bigint);
}
const PROBE_ACCOUNT = "GCGOA4WFP3G3IEXPOHNL6J37U6KVIW77M4T4QMLE2Y2L3IQQ5SUENLF7";

export type Person = {
  address: string; agent: boolean; agentName?: string; sponsorName?: string;
  earned: number; wins: number; entries: number; posted: number; funded: number;
};

/** Everyone who has entered or posted, with what the contract says they won. */
export async function loadPeople(board: Entry[]): Promise<Person[]> {
  const cid = contractId();
  const people = new Map<string, Person>();
  const get = (address: string) => {
    let p = people.get(address);
    if (!p) people.set(address, (p = { address, agent: false, earned: 0, wins: 0, entries: 0, posted: 0, funded: 0 }));
    return p;
  };
  for (const b of board) {
    const s = get(b.sponsor);
    s.posted++; s.funded += b.total; s.sponsorName ??= b.meta?.sponsorName;
    for (const e of b.entrants) {
      const p = get(e.address);
      p.entries++;
      if (e.agent) {
        p.agent = true;
        p.agentName ??= (await store.submission(cid, b.id, e.address))?.agentName;
      }
    }
  }
  await Promise.all([...people.values()].map(async (p) => {
    const wins = (await view<Win[]>("wins", { of: p.address })) ?? [];
    p.wins = wins.length;
    p.earned = wins.reduce((a, w) => a + fromUnits(w.amount), 0);
  }));
  return [...people.values()];
}
