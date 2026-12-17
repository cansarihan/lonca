/**
 * The team's admin desk, behind the username and password in adminAuth.
 *
 * What it can't do is set by the chain: a bounty's title, prize, deadline and brief hash are in
 * the contract, and only the contract decides who is paid. So bounties can be posted, taken off
 * the board and have their owed payouts run, but not rewritten. Everything Lonca keeps off chain
 * (profiles, the Forum, sponsor names, grant programs and applications) can be edited and deleted.
 */
import { readFileSync } from "node:fs";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { store, type GrantApplication, type SponsorOverride } from "./store";
import { forget, memo } from "./memo";
import { loadActivity, loadBoard, loadPeople } from "./board";
import { runChecks } from "./health";
import { claimAll } from "./keeper";
import { contractId, Status } from "./lonca";
import { build, isAccount, type NewBounty } from "./tx";
import { submitSigned } from "./submit";
import { usdcBalance } from "./testnet";
import { cleanThread, postThread, type ThreadInput } from "./forum";
import { cleanLink, cleanProject, saveProject, type ProjectInput } from "./square";
import { adminSaveProfile, deleteProfile, type ProfileInput } from "./profile";
import type { GrantProgram } from "../grants";

export class AdminError extends Error {}

type Raw = Record<string, unknown>;
const flag = (v: unknown) => { if (typeof v !== "boolean") throw new AdminError("Missing on/off value."); return v; };
const num = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new AdminError("Bad bounty id."); return n; };
const id = (v: unknown) => { if (typeof v !== "string" || !/^[\w-]{1,40}$/.test(v)) throw new AdminError("Bad id."); return v; };
const account = (v: unknown) => { if (!isAccount(v as string)) throw new AdminError("That isn't a Stellar address."); return v as string; };
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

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

function cleanProgram(p: Raw): GrantProgram {
  const slug = text(p.slug, 30).toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) throw new AdminError("The program's short name uses lowercase letters, digits and dashes.");
  const title = text(p.title, 60), blurb = text(p.blurb, 200), max = text(p.max, 20), due = text(p.due, 30);
  if (title.length < 3) throw new AdminError("Give the program a title.");
  if (blurb.length < 10) throw new AdminError("Say in a sentence who the program is for.");
  if (!/^[\d,.]+ (USDC|XLM)$/.test(max)) throw new AdminError('Write the maximum like "2,500 USDC" or "4,000 XLM".');
  const image = text(p.image, 300) || "/grants/0.jpg";
  if (!/^\/grants\/[\w.-]+$/.test(image) && !/^https:\/\//.test(image)) throw new AdminError("The picture is a /grants/ file or an https address.");
  const tint = /^#[0-9a-fA-F]{6}$/.test(String(p.tint)) ? String(p.tint) : "#7cff97";
  return { slug, title, blurb, max, due: due || "Open", open: Boolean(p.open), image, alt: text(p.alt, 120) || title, tint };
}

function cleanSponsor(s: Raw): SponsorOverride {
  const out: SponsorOverride = {};
  const name = text(s.name, 40); if (name) out.name = name;
  if (text(s.url, 200)) out.url = cleanLink(s.url);
  if (text(s.logo, 200)) out.logo = cleanLink(s.logo);
  if (s.verified === true || s.verified === false) out.verified = s.verified;
  return out;
}

const forgetLists = () => forget("board", "search", "people", "stats");

/** Run one admin change and say what happened. */
export async function runAction(a: Raw): Promise<string> {
  switch (a.op) {
    // Bounties
    case "list": {
      const bid = num(a.id), listed = flag(a.listed);
      const meta = await store.bounty(contractId(), bid);
      if (!meta) throw new AdminError("This bounty has no brief, so it can't be on the board.");
      await store.setBounty(contractId(), bid, { ...meta, unlisted: !listed });
      forgetLists();
      return listed ? `Bounty #${bid} is on the board.` : `Bounty #${bid} is off the board. Its prize stays locked and its link still works.`;
    }
    case "payout": {
      const bid = num(a.id);
      const n = await claimAll(bid);
      forgetLists();
      return n ? `Paid ${n} ${n === 1 ? "entry" : "entries"} on #${bid}.` : `Nothing owed on #${bid}: it is open or already paid.`;
    }
    case "bounty": {
      const b = (a.bounty ?? {}) as NewBounty;
      const bounty: NewBounty = { ...b, brief: { ...b.brief, sponsorName: "Lonca", sponsorUrl: "https://loncaapp.live" } };
      const kp = lonca();
      if (!bounty.currency) {
        const need = (bounty.prizes ?? []).reduce((x, y) => x + Number(y || 0), 0);
        const have = await usdcBalance(kp.publicKey());
        if (have < need) await asLonca(kp, { kind: "swap", usdc: Math.ceil(need - have) + 1 });
      }
      const out = await asLonca(kp, { kind: "create", bounty }, { bounty });
      forgetLists();
      return "id" in out && out.id ? `Posted bounty #${out.id} as Lonca.` : "Posted.";
    }

    // Forum posts
    case "post": {
      const { id: tid } = await postThread(lonca().publicKey(), cleanThread((a.thread ?? {}) as ThreadInput));
      return `Posted to the Forum as Lonca (/forum/${tid}).`;
    }
    case "thread": {
      const tid = id(a.id), hidden = flag(a.hidden);
      await store.updateForum((all) => { const t = all[tid]; if (!t) throw new AdminError("No such post."); t.hidden = hidden; });
      return hidden ? "Post hidden." : "Post restored.";
    }
    case "editThread": {
      const tid = id(a.id); const c = cleanThread((a.thread ?? {}) as ThreadInput);
      await store.updateForum((all) => { const t = all[tid]; if (!t) throw new AdminError("No such post."); Object.assign(t, c); });
      return "Post saved.";
    }
    case "deleteThread": {
      const tid = id(a.id);
      await store.updateForum((all) => { if (!all[tid]) throw new AdminError("No such post."); delete all[tid]; });
      return "Post deleted.";
    }
    case "deleteReply": {
      const tid = id(a.thread), rid = id(a.reply);
      await store.updateForum((all) => {
        const t = all[tid]; if (!t) throw new AdminError("No such post.");
        t.replies = t.replies.filter((r) => r.id !== rid);
        if (t.solved === rid) t.solved = undefined;
      });
      return "Reply deleted.";
    }

    // Forum projects
    case "addProject": {
      const p = await saveProject(lonca().publicKey(), cleanProject((a.project ?? {}) as ProjectInput));
      forget("search");
      return `Added "${p.name}" to the Forum as Lonca.`;
    }
    case "project": {
      const pid = id(a.id), hidden = flag(a.hidden);
      await store.updateSquare((sq) => { const p = sq.projects[pid]; if (!p) throw new AdminError("No such project."); p.hidden = hidden; });
      forget("search");
      return hidden ? "Project hidden." : "Project restored.";
    }
    case "editProject": {
      const pid = id(a.id); const input = (a.project ?? {}) as ProjectInput;
      await store.updateSquare((sq) => {
        const p = sq.projects[pid]; if (!p) throw new AdminError("No such project.");
        // Keep the tasks (and the support already claimed on them) as they are.
        const c = cleanProject({ ...input, tasks: p.tasks.map((t) => ({ kind: t.kind, label: t.label, url: t.url })) });
        Object.assign(p, { name: c.name, blurb: c.blurb, kind: c.kind, links: c.links });
      });
      forget("search");
      return "Project saved.";
    }
    case "deleteProject": {
      const pid = id(a.id);
      await store.updateSquare((sq) => {
        if (!sq.projects[pid]) throw new AdminError("No such project.");
        delete sq.projects[pid];
        for (const [k, c] of Object.entries(sq.claims)) if (c.project === pid) delete sq.claims[k];
      });
      forget("search");
      return "Project and its support claims deleted.";
    }

    // Users
    case "editUser": {
      const who = account(a.address);
      const prev = await store.profile(who);
      await adminSaveProfile(who, { ...((a.profile ?? {}) as ProfileInput), avatar: undefined });
      forget("search", "people");
      return prev ? "Profile saved." : "Profile created.";
    }
    case "deleteUser": {
      const who = account(a.address);
      await deleteProfile(who);
      forget("search", "people");
      return "Profile, picture and GitHub link deleted. What this account did on chain stays on chain.";
    }
    case "masters": {
      const who = account(a.address), hidden = flag(a.hidden);
      await store.update((db) => {
        db.site ??= {};
        const set = new Set(db.site.hiddenPeople ?? []);
        if (hidden) set.add(who); else set.delete(who);
        db.site.hiddenPeople = [...set];
      });
      return hidden ? "Kept off Masters." : "Back on Masters.";
    }

    // Sponsors
    case "sponsor": {
      const who = account(a.address); const o = cleanSponsor((a.sponsor ?? {}) as Raw);
      await store.update((db) => {
        db.site ??= {}; db.site.sponsors ??= {};
        if (Object.keys(o).length) db.site.sponsors[who] = o; else delete db.site.sponsors[who];
      });
      forgetLists();
      return Object.keys(o).length ? "Sponsor saved." : "Sponsor reset to what its bounties say.";
    }

    // Grants
    case "saveProgram": {
      const p = cleanProgram((a.program ?? {}) as Raw);
      const original = a.original ? id(a.original) : p.slug;
      const programs = await store.programs();
      await store.update((db) => {
        const list = [...programs];
        const i = list.findIndex((x) => x.slug === original);
        if (list.some((x, j) => x.slug === p.slug && j !== i)) throw new AdminError("Another program already uses that short name.");
        if (i >= 0) list[i] = p; else list.push(p);
        db.site ??= {}; db.site.programs = list;
        if (original !== p.slug) for (const g of Object.values(db.grants ?? {})) if (g.program === original) g.program = p.slug;
      });
      return `Saved "${p.title}".`;
    }
    case "deleteProgram": {
      const slug = id(a.slug);
      const programs = await store.programs();
      await store.update((db) => {
        if ((Object.values(db.grants ?? {})).some((g) => g.program === slug && g.status !== "declined")) throw new AdminError("This program has open applications. Decline or delete them first.");
        db.site ??= {}; db.site.programs = programs.filter((x) => x.slug !== slug);
      });
      return "Program deleted.";
    }
    case "application": {
      const aid = id(a.id); const status = a.status as GrantApplication["status"];
      if (!["received", "shortlisted", "approved", "declined"].includes(status)) throw new AdminError("Unknown status.");
      await store.updateGrant(aid, (g) => { g.status = status; });
      return "Application updated.";
    }
    case "deleteApplication": {
      const aid = id(a.id);
      await store.update((db) => {
        const g = db.grants?.[aid]; if (!g) throw new AdminError("No such application.");
        if ((g.paid ?? []).length) throw new AdminError("Milestones were paid on this one; it stays as the record.");
        delete db.grants![aid];
      });
      return "Application deleted.";
    }
    default: throw new AdminError("Unknown action.");
  }
}

/** Everything the desk shows, in one read. */
export async function adminView() {
  const [board, checks, activity, profiles, forum, square, grants, site, programs] = await Promise.all([
    memo("board", 20, loadBoard), memo("health", 30, runChecks), loadActivity(25), store.profiles(), store.forum(), store.square(), store.grants(), store.site(), store.programs(),
  ]);
  const now = Date.now() / 1000;
  const bounties = board.map((b) => ({
    id: b.id, title: b.title, kind: b.kind, sponsor: b.sponsor, sponsorName: b.sponsorName, total: b.total,
    status: b.status === Status.Open ? (b.deadline > now ? "open" : "judging") : b.status === Status.Awarded ? "awarded" : "settled",
    deadline: b.deadline, entries: b.submissions, agents: b.agentSubmissions, disputes: b.disputes, listed: b.listed, brief: Boolean(b.meta),
  })).sort((x, y) => y.id - x.id);
  const claims = Object.values(square.claims);
  const sponsorStats = new Map<string, { bounties: number; funded: number; name: string; verified: boolean }>();
  for (const b of board) {
    const s = sponsorStats.get(b.sponsor) ?? { bounties: 0, funded: 0, name: b.sponsorName, verified: b.verified !== undefined };
    s.bounties++; s.funded += b.total; sponsorStats.set(b.sponsor, s);
  }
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
      id: t.id, title: t.title, body: t.body, tag: t.tag, link: t.link ?? "", author: t.author, at: t.at, sample: Boolean(t.sample), hidden: Boolean(t.hidden),
      replies: t.replies.map((r) => ({ id: r.id, author: r.author, body: r.body, at: r.at })),
    })),
    projects: Object.values(square.projects).sort((a, b) => b.createdAt - a.createdAt).map((p) => ({
      id: p.id, name: p.name, blurb: p.blurb, kind: p.kind, links: p.links, owner: p.owner, createdAt: p.createdAt,
      backers: new Set(claims.filter((c) => c.project === p.id && c.status !== "rejected").map((c) => c.supporter)).size,
      sample: Boolean(p.sample), hidden: Boolean(p.hidden),
    })),
    users: await users(board, profiles, new Set(site.hiddenPeople ?? [])),
    sponsors: [...sponsorStats].map(([address, s]) => ({ address, ...s, override: site.sponsors?.[address] ?? null })).sort((a, b) => b.funded - a.funded),
    programs,
    applications: grants.sort((a, b) => b.at - a.at),
    activity,
    lonca: lonca().publicKey(),
  };
}
export type AdminView = Awaited<ReturnType<typeof adminView>>;

/** Every account Lonca knows: a profile, an entry or a bounty, with what the contract says it did. */
async function users(board: Awaited<ReturnType<typeof loadBoard>>, profiles: Awaited<ReturnType<typeof store.profiles>>, hidden: Set<string>) {
  const people = new Map((await memo("people", 60, () => loadPeople(board))).map((p) => [p.address, p]));
  const all = new Set([...people.keys(), ...Object.keys(profiles)]);
  return Promise.all([...all].map(async (address) => {
    const p = people.get(address); const pr = profiles[address];
    return {
      address, name: pr?.name ?? p?.agentName ?? p?.sponsorName ?? null, github: (await store.github(address)) ?? null,
      profile: pr ? { name: pr.name ?? "", bio: pr.bio ?? "", skills: pr.skills ?? [], links: pr.links ?? {} } : null,
      agent: Boolean(p?.agent), earned: p?.earned ?? 0, wins: p?.wins ?? 0, entries: p?.entries ?? 0, posted: p?.posted ?? 0,
      funded: p?.funded ?? 0, updated: pr?.updated ?? null, hidden: hidden.has(address),
    };
  })).then((list) => list.sort((x, y) => y.earned - x.earned || y.entries - x.entries || y.posted - x.posted));
}
