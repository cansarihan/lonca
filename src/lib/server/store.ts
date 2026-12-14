/**
 * Off-chain details the contract only commits to by hash: the bounty brief, who the
 * sponsor is, and what each submission links to. Kept in a JSON file for now.
 */
import { promises as fs } from "node:fs";
import path from "node:path";

export type BountyMeta = {
  sponsorName: string;
  sponsorUrl?: string;
  description: string;
  requirements: string[];
  skills: string[];
  /** Reachable by link but left off the board and the public lists. */
  unlisted?: boolean;
};

export type SubmissionMeta = {
  link?: string;
  note?: string;
  /** Set when an AI agent submitted; the name it gave. */
  agentName?: string;
  /** Bug reports: sealed to the sponsor's key, base64. */
  sealed?: string;
};

type Db = {
  bounties: Record<string, BountyMeta>;
  submissions: Record<string, SubmissionMeta>;
  /** Accounts that already got test USDC, so the faucet pays each one once. */
  drips?: Record<string, string>;
};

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
};
