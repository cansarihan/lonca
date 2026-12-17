/**
 * The team's admin desk. Admins are set on the server in ADMIN_ADDRESSES (comma-separated
 * G-addresses); every change is a signed write, like profiles. Nothing here can move money:
 * the contract decides who is paid, the admin can only ask the keeper to pay what is owed.
 */
import { store } from "./store";
import { forget, memo } from "./memo";
import { loadActivity, loadBoard } from "./board";
import { runChecks } from "./health";
import { claimAll } from "./keeper";
import { contractId, Status } from "./lonca";
import { readFileSync } from "node:fs";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { build, type NewBounty } from "./tx";
import { submitSigned } from "./submit";
import { usdcBalance } from "./testnet";
import { cleanThread, postThread, type ThreadInput } from "./forum";
import { cleanProject, saveProject, type ProjectInput } from "./square";
import { loadPeople } from "./board";

export const ADMIN_PURPOSE = "lonca:admin";
export class AdminError extends Error {}

export function admins(): string[] {
  return (process.env.ADMIN_ADDRESSES ?? "").split(",").map((a) => a.trim()).filter(Boolean);
}
export const isAdmin = (a: string) => admins().includes(a);

export type AdminAction =
  | { op: "list"; id: number; listed: boolean }
  | { op: "thread"; id: string; hidden: boolean }
  | { op: "project"; id: string; hidden: boolean }
  | { op: "payout"; id: number }
  /** Post as the Lonca sponsor account: a bounty (its USDC comes from Lonca's own XLM), a Forum post or a project. */
  | { op: "bounty"; bounty: NewBounty }
  | { op: "post"; thread: ReturnType<typeof cleanThread> }
  | { op: "addProject"; project: ReturnType<typeof cleanProject> };

export function cleanAction(a: Partial<AdminAction> & Record<string, unknown>): AdminAction {
  const flag = (v: unknown) => { if (typeof v !== "boolean") throw new AdminError("Missing on/off value."); return v; };
  const num = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new AdminError("Bad bounty id."); return n; };
  const str = (v: unknown) => { if (typeof v !== "string" || !/^[\w-]{1,40}$/.test(v)) throw new AdminError("Bad id."); return v; };
  switch (a.op) {
    case "list": return { op: "list", id: num(a.id), listed: flag(a.listed) };
    case "thread": return { op: "thread", id: str(a.id), hidden: flag(a.hidden) };
    case "project": return { op: "project", id: str(a.id), hidden: flag(a.hidden) };
    case "payout": return { op: "payout", id: num(a.id) };
    case "bounty": {
      const b = (a.bounty ?? {}) as NewBounty;
      return { op: "bounty", bounty: { ...b, brief: { ...b.brief, sponsorName: "Lonca", sponsorUrl: "https://loncaapp.live" } } };
    }
    case "post": return { op: "post", thread: cleanThread((a.thread ?? {}) as ThreadInput) };
    case "addProject": return { op: "addProject", project: cleanProject((a.project ?? {}) as ProjectInput) };
    default: throw new AdminError("Unknown action.");
  }
}

/** The Lonca sponsor account, kept on the server with the other seed keys. */
function lonca(): Keypair {
  const keys = JSON.parse(readFileSync("data/seed-keys.json", "utf8")) as Record<string, string>;
  if (!keys["sponsor:Lonca"]) throw new AdminError("The Lonca sponsor key isn't on this server.");
  return Keypair.fromSecret(keys["sponsor:Lonca"]);
}
async function asLonca(kp: Keypair, action: Parameters<typeof build>[1], extra: Parameters<typeof submitSigned>[1] = {}) {
  const { xdr } = await build(kp.publicKey(), action);
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(kp);
  return submitSigned(tx.toXDR(), extra);
}

export async function applyAction(a: AdminAction): Promise<string> {
  const contract = contractId();
  switch (a.op) {
    case "list": {
      const meta = await store.bounty(contract, a.id);
      if (!meta) throw new AdminError("This bounty has no brief, so it can't be on the board.");
      await store.setBounty(contract, a.id, { ...meta, unlisted: !a.listed });
      forget("board", "search", "people", "stats");
      return a.listed ? `Bounty #${a.id} is on the board.` : `Bounty #${a.id} is off the board. Its prize stays locked and its link still works.`;
    }
    case "thread":
      await store.updateForum((all) => { const t = all[a.id]; if (!t) throw new AdminError("No such post."); t.hidden = a.hidden; });
      return a.hidden ? "Post hidden." : "Post restored.";
    case "project":
      await store.updateSquare((sq) => { const p = sq.projects[a.id]; if (!p) throw new AdminError("No such project."); p.hidden = a.hidden; });
      forget("search");
      return a.hidden ? "Project hidden." : "Project restored.";
    case "payout": {
      const n = await claimAll(a.id);
      forget("board", "people", "stats");
      return n ? `Paid ${n} ${n === 1 ? "entry" : "entries"} on #${a.id}.` : `Nothing owed on #${a.id}: it is open or already paid.`;
    }
    case "bounty": {
      const kp = lonca();
      if (!a.bounty.currency) {
        const need = (a.bounty.prizes ?? []).reduce((x, y) => x + Number(y || 0), 0);
        const have = await usdcBalance(kp.publicKey());
        if (have < need) await asLonca(kp, { kind: "swap", usdc: Math.ceil(need - have) + 1 });
      }
      const out = await asLonca(kp, { kind: "create", bounty: a.bounty }, { bounty: a.bounty });
      forget("board", "search", "people", "stats");
      return "id" in out && out.id ? `Posted bounty #${out.id} as Lonca.` : "Posted.";
    }
    case "post": {
      const { id } = await postThread(lonca().publicKey(), a.thread);
      return `Posted to the Forum as Lonca (/forum/${id}).`;
    }
    case "addProject": {
      const p = await saveProject(lonca().publicKey(), a.project);
      forget("search");
      return `Added "${p.name}" to the Forum as Lonca.`;
    }
  }
}

/** Everything the desk shows, in one read. */
export async function adminView() {
  const [board, checks, activity, profiles, forum, square, grants] = await Promise.all([
    memo("board", 20, loadBoard), runChecks(), loadActivity(25), store.profiles(), store.forum(), store.square(), store.grants(),
  ]);
  const now = Date.now() / 1000;
  const bounties = board.map((b) => ({
    id: b.id, title: b.title, kind: b.kind, sponsor: b.sponsor, sponsorName: b.sponsorName, total: b.total,
    status: b.status === Status.Open ? (b.deadline > now ? "open" : "judging") : b.status === Status.Awarded ? "awarded" : "settled",
    deadline: b.deadline, entries: b.submissions, agents: b.agentSubmissions, disputes: b.disputes, listed: b.listed, brief: Boolean(b.meta),
  })).sort((x, y) => y.id - x.id);
  const claims = Object.values(square.claims);
  return {
    checks,
    totals: {
      bounties: board.length, listed: board.filter((b) => b.listed).length,
      open: bounties.filter((b) => b.status === "open").length,
      locked: board.filter((b) => b.status === Status.Open).reduce((s, b) => s + b.total, 0),
      entries: board.reduce((s, b) => s + b.submissions, 0),
      disputes: board.reduce((s, b) => s + b.disputes, 0),
      people: Object.keys(profiles).length,
      threads: Object.values(forum).filter((t) => !t.hidden).length,
      projects: Object.values(square.projects).filter((p) => !p.hidden).length,
      pendingClaims: claims.filter((c) => c.status === "pending").length,
      grants: grants.filter((g) => g.status === "received" || g.status === "shortlisted").length,
    },
    bounties,
    threads: Object.values(forum).sort((a, b) => b.at - a.at).map((t) => ({
      id: t.id, title: t.title, author: t.author, at: t.at, replies: t.replies.length, sample: Boolean(t.sample), hidden: Boolean(t.hidden),
    })),
    projects: Object.values(square.projects).sort((a, b) => b.createdAt - a.createdAt).map((p) => ({
      id: p.id, name: p.name, owner: p.owner, createdAt: p.createdAt, backers: new Set(claims.filter((c) => c.project === p.id && c.status !== "rejected").map((c) => c.supporter)).size,
      sample: Boolean(p.sample), hidden: Boolean(p.hidden),
    })),
    activity,
    users: await users(board, profiles),
    lonca: lonca().publicKey(),
  };
}
export type AdminView = Awaited<ReturnType<typeof adminView>>;

/** Every account Lonca knows: a profile, an entry or a bounty, with what the contract says it did. */
async function users(board: Awaited<ReturnType<typeof loadBoard>>, profiles: Awaited<ReturnType<typeof store.profiles>>) {
  const people = new Map((await memo("people", 60, () => loadPeople(board))).map((p) => [p.address, p]));
  const all = new Set([...people.keys(), ...Object.keys(profiles)]);
  return Promise.all([...all].map(async (address) => {
    const p = people.get(address); const pr = profiles[address];
    return {
      address, name: pr?.name ?? p?.agentName ?? p?.sponsorName ?? null, github: (await store.github(address)) ?? null,
      agent: Boolean(p?.agent), earned: p?.earned ?? 0, wins: p?.wins ?? 0, entries: p?.entries ?? 0, posted: p?.posted ?? 0,
      funded: p?.funded ?? 0, updated: pr?.updated ?? null,
    };
  })).then((list) => list.sort((x, y) => y.earned - x.earned || y.entries - x.entries || y.posted - x.posted));
}
