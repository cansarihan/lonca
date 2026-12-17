/**
 * Off-chain details the contract only commits to by hash: the bounty brief, who the
 * sponsor is, and what each submission links to. Kept in a JSON file for now.
 */
import { GRANTS, type GrantProgram } from "../grants";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { Pending } from "./multisig";
import type { Review } from "./review";
import { contractId } from "./lonca";

export type BountyMeta = {
  sponsorName: string;
  sponsorUrl?: string;
  description: string;
  requirements: string[];
  skills: string[];
  /** Bug bounties: the key reports are sealed to. */
  sealKey?: string;
  /** Reachable by link but left off the board and the public lists. */
  unlisted?: boolean;
  /** Entries only from GitHub-verified accounts. */
  buildersOnly?: boolean;
};

export type Question = { id: string; author: string; text: string; at: string; answer?: string; answeredAt?: string };

/** `owner` is set when a person added the agent from their profile; both keys signed for it. */
export type AgentCard = { name: string; model: string; operator: string; description: string; homepage?: string; owner?: string; updated: string };

export type LoncaEvent = {
  slug: string; name: string; tagline: string; description: string; url?: string;
  organizer: string; bounties: number[]; created: string;
};

export type SubmissionMeta = {
  link?: string;
  note?: string;
  /** Set when an AI agent submitted; the name it gave. */
  agentName?: string;
  /** Bug reports: sealed to the sponsor's key, base64. */
  sealed?: string;
};

/** What a person says about themselves. Saved only with a signature from the address. */
export type Profile = {
  name?: string;
  bio?: string;
  links?: { x?: string; github?: string; site?: string; passport?: string };
  /** What they're good at; drives "Bounties for you". */
  skills?: string[];
  /** sha256 of the stored avatar file, so its URL changes when the picture does. */
  avatar?: string;
  updated: string;
};

export type Db = {
  bounties: Record<string, BountyMeta>;
  submissions: Record<string, SubmissionMeta>;
  /** Accounts that already got test USDC, so the faucet pays each one once. */
  drips?: Record<string, string>;
  profiles?: Record<string, Profile>;
  /** Shared-account transactions waiting for co-signers. */
  pending?: Record<string, Pending>;
  /** GitHub logins proven by a gist, by Stellar address. One login, one address. */
  github?: Record<string, string>;
  /** Questions under a bounty and the sponsor's answers, by bounty. */
  questions?: Record<string, Question[]>;
  /** Community votes after entries close: voter -> entrant, by bounty. */
  votes?: Record<string, Record<string, string>>;
  /** Cards AI agents signed about themselves, by agent address. */
  agents?: Record<string, AgentCard>;
  /** Event pages that group bounties, by slug. */
  events?: Record<string, LoncaEvent>;
  /** AI reviews, one per bounty on the current contract. */
  reviews?: Record<string, Review>;
  /** The Square: shared projects, the support claimed on them, and points spent on the showcase. */
  square?: SquareDb;
  grants?: Record<string, GrantApplication>;
  forum?: Record<string, ForumThread>;
  /** What admins change from the desk: grant programs, sponsor names and badges, accounts kept off Masters. */
  site?: Site;
};

export type SponsorOverride = { name?: string; url?: string; logo?: string; verified?: boolean };
export type Site = { programs?: GrantProgram[]; sponsors?: Record<string, SponsorOverride>; hiddenPeople?: string[] };

export type ForumTag = "feedback" | "testing" | "code" | "design" | "show";
export type ForumReply = { id: string; author: string; body: string; link?: string; at: number; helpful: string[] };
export type ForumThread = {
  id: string; author: string; title: string; body: string; tag: ForumTag; link?: string; at: number;
  replies: ForumReply[]; helpful: string[]; solved?: string; sample?: boolean;
  /** Taken down from the admin panel; kept so it can be restored. */
  hidden?: boolean;
};

export type GrantApplication = {
  id: string; program: string; applicant: string; project: string; plan: string; link: string;
  at: number; status: "received" | "shortlisted" | "approved" | "declined";
  /** Milestone payments a reviewer sent, each checked on Horizon before it was recorded. */
  paid?: { milestone: number; amount: number; tx: string; by: string; at: number }[];
  reviewedBy?: string;
};

export type SquareTaskKind = "follow" | "join" | "try" | "feedback";
export type SquareTask = { id: string; kind: SquareTaskKind; label: string; url?: string };
export type SquareProject = {
  id: string; owner: string; name: string; blurb: string; kind: number; links: string[];
  tasks: SquareTask[]; createdAt: number; featuredUntil?: number; boostedUntil?: number; sample?: boolean;
  /** Taken down from the admin panel; kept so it can be restored. */
  hidden?: boolean;
};
export type SquareClaim = {
  id: string; project: string; task: string; supporter: string; at: number;
  status: "pending" | "approved" | "rejected"; note?: string;
  /** Why a person must look at it: the two accounts back each other, or the task can't be checked by Lonca. */
  hold?: "reciprocal" | "owner";
  /** Unverifiable tasks (follow, join) approve themselves after this time unless the owner rejects them. */
  autoAt?: number;
};
export type SquareSpend = { address: string; project: string; points: number; at: number };
export type SquareDb = { projects: Record<string, SquareProject>; claims: Record<string, SquareClaim>; spends: SquareSpend[] };

const FILE = path.join(process.cwd(), "data", "lonca.json");

async function load(): Promise<Db> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as Db;
  } catch {
    return { bounties: {}, submissions: {} };
  }
}

async function save(db: Db) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  const tmp = FILE + ".tmp";
  await fs.writeFile(tmp, JSON.stringify(db, null, 2));
  await fs.rename(tmp, FILE);
}

const bKey = (contract: string, id: bigint | number) => `${contract}:${id}`;
const sKey = (contract: string, id: bigint | number, who: string) => `${contract}:${id}:${who}`;

/** Square writes run one after another in this process. */
let squareQueue: Promise<unknown> = Promise.resolve();

export const store = {
  async bounty(contract: string, id: bigint | number) {
    return (await load()).bounties[bKey(contract, id)];
  },
  async setBounty(contract: string, id: bigint | number, meta: BountyMeta) {
    const db = await load();
    db.bounties[bKey(contract, id)] = meta;
    await save(db);
  },
  async submission(contract: string, id: bigint | number, who: string) {
    return (await load()).submissions[sKey(contract, id, who)];
  },
  async setSubmission(contract: string, id: bigint | number, who: string, meta: SubmissionMeta) {
    const db = await load();
    db.submissions[sKey(contract, id, who)] = meta;
    await save(db);
  },
  async site(): Promise<Site> {
    return (await load()).site ?? {};
  },
  /** Grant programs: the admin's list once one is saved, the built-in list before that. */
  async programs(): Promise<GrantProgram[]> {
    return (await load()).site?.programs ?? GRANTS;
  },
  /** Read, change and save anything in one queued step. For the admin desk. */
  async update<T>(change: (db: Db) => T): Promise<T> {
    const run = squareQueue.then(async () => {
      const db = await load();
      const out = change(db);
      await save(db);
      return out;
    });
    squareQueue = run.catch(() => {});
    return run;
  },
  async profile(address: string) {
    return (await load()).profiles?.[address];
  },
  async profiles() {
    return (await load()).profiles ?? {};
  },
  async setProfile(address: string, profile: Profile) {
    const db = await load();
    db.profiles ??= {};
    db.profiles[address] = profile;
    await save(db);
  },
  async review(id: number) {
    return (await load()).reviews?.[bKey(contractId(), id)];
  },
  async setReview(id: number, review: Review) {
    const db = await load();
    db.reviews ??= {};
    db.reviews[bKey(contractId(), id)] = review;
    await save(db);
  },
  async github(address: string) {
    return (await load()).github?.[address];
  },
  async githubOwner(login: string) {
    const all = (await load()).github ?? {};
    return Object.keys(all).find((a) => all[a].toLowerCase() === login.toLowerCase());
  },
  async setGithub(address: string, login: string) {
    const db = await load();
    db.github ??= {};
    db.github[address] = login;
    await save(db);
  },
  async questions(id: number) {
    return (await load()).questions?.[bKey(contractId(), id)] ?? [];
  },
  async setQuestions(id: number, list: Question[]) {
    const db = await load();
    db.questions ??= {};
    db.questions[bKey(contractId(), id)] = list;
    await save(db);
  },
  async votes(id: number) {
    return (await load()).votes?.[bKey(contractId(), id)] ?? {};
  },
  async setVote(id: number, voter: string, entrant: string) {
    const db = await load();
    db.votes ??= {};
    (db.votes[bKey(contractId(), id)] ??= {})[voter] = entrant;
    await save(db);
  },
  async agentCard(address: string) {
    return (await load()).agents?.[address];
  },
  async agentCards() {
    return (await load()).agents ?? {};
  },
  async setAgentCard(address: string, card: AgentCard) {
    const db = await load();
    db.agents ??= {};
    db.agents[address] = card;
    await save(db);
  },
  async event(slug: string) {
    return (await load()).events?.[slug];
  },
  async events() {
    return Object.values((await load()).events ?? {});
  },
  async setEvent(e: LoncaEvent) {
    const db = await load();
    db.events ??= {};
    db.events[e.slug] = e;
    await save(db);
  },
  async grants(): Promise<GrantApplication[]> {
    return Object.values((await load()).grants ?? {});
  },
  async addGrant(a: GrantApplication, check: (all: GrantApplication[]) => void) {
    const run = squareQueue.then(async () => {
      const db = await load();
      db.grants ??= {};
      check(Object.values(db.grants));
      db.grants[a.id] = a;
      await save(db);
      return a;
    });
    squareQueue = run.catch(() => {});
    return run;
  },
  /** Change one application in a queued step; `fn` may throw to refuse. */
  async updateGrant(id: string, fn: (a: GrantApplication) => void) {
    const run = squareQueue.then(async () => {
      const db = await load();
      const a = db.grants?.[id];
      if (!a) throw new Error("No such application.");
      fn(a);
      await save(db);
      return a;
    });
    squareQueue = run.catch(() => {});
    return run;
  },
  async forum(): Promise<Record<string, ForumThread>> {
    return (await load()).forum ?? {};
  },
  /** Read, change and save the forum in one queued step, like the Square. */
  async updateForum<T>(change: (threads: Record<string, ForumThread>) => T): Promise<T> {
    const run = squareQueue.then(async () => {
      const db = await load();
      db.forum ??= {};
      const out = change(db.forum);
      await save(db);
      return out;
    });
    squareQueue = run.catch(() => {});
    return run;
  },
  async square(): Promise<SquareDb> {
    return (await load()).square ?? { projects: {}, claims: {}, spends: [] };
  },
  /** Read, change and save the Square in one step, so two writes don't overwrite each other's reads. */
  async updateSquare<T>(change: (sq: SquareDb) => T): Promise<T> {
    const run = squareQueue.then(async () => {
      const db = await load();
      db.square ??= { projects: {}, claims: {}, spends: [] };
      const out = change(db.square);
      await save(db);
      return out;
    });
    squareQueue = run.catch(() => {});
    return run;
  },
  async pending(id: string) {
    return (await load()).pending?.[id];
  },
  async setPending(p: Pending) {
    const db = await load();
    db.pending ??= {};
    db.pending[p.id] = p;
    await save(db);
  },
  /** Record a faucet payout; false if this account was already paid this kind of drip. */
  async claimDrip(account: string, kind: "entry" | "sponsor" | "xlm" = "entry") {
    const db = await load();
    db.drips ??= {};
    const key = kind === "entry" ? account : `${kind}:${account}`;
    if (db.drips[key]) return false;
    db.drips[key] = new Date().toISOString();
    await save(db);
    return true;
  },
  /** Give a drip back when its payment failed, so the account can ask again. */
  async releaseDrip(account: string, kind: "entry" | "sponsor" | "xlm" = "entry") {
    const db = await load();
    delete db.drips?.[kind === "entry" ? account : `${kind}:${account}`];
    await save(db);
  },
};
