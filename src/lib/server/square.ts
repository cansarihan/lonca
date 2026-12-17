/**
 * The Square: builders share a project, list small support tasks, and earn points for doing
 * other people's tasks. Points are off-chain reputation, never tokens. They buy a day in the
 * stall in the bazaar for your own project, or a boost up the project list.
 *
 * Abuse rules, all enforced here:
 * - Only accounts with a verified GitHub (the builder check) earn points.
 * - Points per task are fixed by its kind, so an owner can't print points.
 * - Follow and join can't be checked by Lonca: they wait 24 hours, and the owner can reject them.
 * - Two accounts that back each other within a week go to the owner for review instead.
 * - Each supporter earns at most DAILY_CAP points per UTC day.
 * - Links must be full https URLs; known link shorteners are refused.
 */
import { randomUUID } from "node:crypto";
import { store, type SquareClaim, type SquareDb, type SquareProject, type SquareTask, type SquareTaskKind } from "./store";

export const SQUARE_PURPOSE = "lonca:square";
export const POINTS: Record<SquareTaskKind, number> = { follow: 5, join: 5, try: 20, feedback: 15 };
export const TASK_LABEL: Record<SquareTaskKind, string> = { follow: "Follow", join: "Join", try: "Try it on testnet", feedback: "Write feedback" };
export const DAILY_CAP = 40;
export const FEATURE_COST = 60;
export const FEATURE_HOURS = 24;
export const BOOST_COST = 20;
export const BOOST_HOURS = 48;
/** The bazaar has this many stalls; when they're taken, the earliest to expire frees first. */
export const STALLS = 3;
const HOLD_HOURS = 24;
const RECIPROCAL_DAYS = 7;
const MAX_PROJECTS = 3;
const SHORTENERS = new Set(["bit.ly", "t.co", "tinyurl.com", "goo.gl", "ow.ly", "is.gd", "buff.ly", "rebrand.ly", "cutt.ly", "shorturl.at", "tiny.cc", "rb.gy", "s.id", "lnkd.in", "t.ly"]);

export class SquareError extends Error {}

const now = () => Math.floor(Date.now() / 1000);
const day = (t: number) => Math.floor(t / 86_400);

/** A full https link whose real domain is visible; shorteners hide where you go. */
export function cleanLink(raw: unknown): string {
  const s = String(raw ?? "").trim();
  let u: URL;
  try { u = new URL(s); } catch { throw new SquareError(`"${s.slice(0, 60)}" is not a link.`); }
  if (u.protocol !== "https:") throw new SquareError("Links must start with https://.");
  const host = u.hostname.replace(/^www\./, "");
  if (SHORTENERS.has(host)) throw new SquareError(`Use the full link instead of ${host}; supporters should see where it goes.`);
  if (u.username || u.password) throw new SquareError("Links can't carry a username or password.");
  return u.toString().slice(0, 300);
}

export type ProjectInput = { name?: string; blurb?: string; kind?: number; links?: string[]; tasks?: { kind?: string; label?: string; url?: string }[] };

export function cleanProject(p: ProjectInput) {
  const name = String(p.name ?? "").trim().replace(/\s+/g, " ").slice(0, 60);
  const blurb = String(p.blurb ?? "").trim().replace(/\s+/g, " ").slice(0, 240);
  if (name.length < 2) throw new SquareError("Give the project a name.");
  if (blurb.length < 10) throw new SquareError("Say in a sentence what the project does.");
  const kind = [0, 1, 2, 3].includes(Number(p.kind)) ? Number(p.kind) : 2;
  const links = [...new Set((p.links ?? []).filter((l) => String(l ?? "").trim()).slice(0, 6).map(cleanLink))];
  const tasks = (p.tasks ?? []).slice(0, 6).map((t) => {
    const k = String(t.kind) as SquareTaskKind;
    if (!(k in POINTS)) throw new SquareError("Unknown task type.");
    const label = String(t.label ?? "").trim().replace(/\s+/g, " ").slice(0, 80) || TASK_LABEL[k];
    const url = t.url && String(t.url).trim() ? cleanLink(t.url) : undefined;
    if ((k === "follow" || k === "join" || k === "try") && !url) throw new SquareError(`"${label}" needs the link supporters should open.`);
    return { kind: k, label, ...(url ? { url } : {}) };
  });
  if (!tasks.length) throw new SquareError("Add at least one support task.");
  return { name, blurb, kind, links, tasks };
}

export type ClaimInput = { project?: string; task?: string; note?: string };
export function cleanClaim(c: ClaimInput) {
  return { project: String(c.project ?? "").slice(0, 64), task: String(c.task ?? "").slice(0, 64), note: String(c.note ?? "").trim().slice(0, 600) };
}

/** Points per address: approved and waiting, today's total against the cap, and what has been spent. */
export function ledger(sq: SquareDb, address: string, at = now()) {
  let earned = 0, waiting = 0, today = 0;
  for (const c of Object.values(sq.claims)) {
    if (c.supporter !== address || c.status === "rejected") continue;
    const p = pointsOf(sq, c);
    if (isApproved(c, at)) earned += p; else waiting += p;
    if (day(c.at) === day(at)) today += p;
  }
  const spent = sq.spends.filter((s) => s.address === address).reduce((a, s) => a + s.points, 0);
  return { earned, waiting, today, spent, available: earned - spent };
}

function pointsOf(sq: SquareDb, c: SquareClaim) {
  const task = sq.projects[c.project]?.tasks.find((t) => t.id === c.task);
  return task ? POINTS[task.kind] : 0;
}

/** A held follow or join counts once its 24 hours pass, unless the owner rejected it. */
export function isApproved(c: SquareClaim, at = now()) {
  return c.status === "approved" || (c.status === "pending" && c.hold !== "reciprocal" && c.autoAt !== undefined && c.autoAt <= at);
}

/** The state a viewer sees for a claim. */
export function claimState(c: SquareClaim | undefined, at = now()): "open" | "checking" | "done" | "rejected" {
  if (!c) return "open";
  if (c.status === "rejected") return "rejected";
  return isApproved(c, at) ? "done" : "checking";
}

export async function saveProject(owner: string, input: ReturnType<typeof cleanProject>, id?: string) {
  return store.updateSquare((sq) => {
    if (id) {
      const p = sq.projects[id];
      if (!p) throw new SquareError("No such project.");
      if (p.owner !== owner) throw new SquareError("Only the owner can change this project.");
      // Tasks keep their ids when unchanged, so claims on them stay attached.
      const tasks = input.tasks.map((t) => p.tasks.find((o) => o.kind === t.kind && o.label === t.label && o.url === t.url) ?? { ...t, id: randomUUID().slice(0, 8) });
      sq.projects[id] = { ...p, ...input, tasks };
      return sq.projects[id];
    }
    const mine = Object.values(sq.projects).filter((p) => p.owner === owner && !p.sample);
    if (mine.length >= MAX_PROJECTS) throw new SquareError(`One account can share up to ${MAX_PROJECTS} projects.`);
    const project: SquareProject = { id: randomUUID().slice(0, 10), owner, ...input, tasks: input.tasks.map((t) => ({ ...t, id: randomUUID().slice(0, 8) })), createdAt: now() };
    sq.projects[project.id] = project;
    return project;
  });
}

export async function claimTask(supporter: string, input: ReturnType<typeof cleanClaim>) {
  const verified = Boolean(await store.github(supporter));
  if (!verified) throw new SquareError("Verify your GitHub on your profile first. Only verified builders earn points, so fake accounts can't farm them.");
  return store.updateSquare((sq) => {
    const p = sq.projects[input.project];
    const task = p?.tasks.find((t) => t.id === input.task);
    if (!p || p.hidden || !task) throw new SquareError("That task no longer exists.");
    if (p.owner === supporter) throw new SquareError("You can't support your own project.");
    if (Object.values(sq.claims).some((c) => c.project === p.id && c.task === task.id && c.supporter === supporter && c.status !== "rejected")) throw new SquareError("You already did this one.");
    if (task.kind === "feedback" && input.note.length < 40) throw new SquareError("Feedback needs at least 40 characters, so the owner gets something useful.");
    if (task.kind === "try" && input.note.length < 8) throw new SquareError("Add the transaction hash or a line on what you tried.");
    const at = now();
    const l = ledger(sq, supporter, at);
    if (l.today + POINTS[task.kind] > DAILY_CAP) throw new SquareError(`You reached today's ${DAILY_CAP}-point limit. It resets at 00:00 UTC.`);
    const since = at - RECIPROCAL_DAYS * 86_400;
    const backsYou = Object.values(sq.claims).some((c) => c.supporter === p.owner && c.at >= since && c.status !== "rejected" && sq.projects[c.project]?.owner === supporter);
    const checkable = task.kind === "follow" || task.kind === "join";
    const claim: SquareClaim = {
      id: randomUUID().slice(0, 12), project: p.id, task: task.id, supporter, at, status: "pending",
      ...(input.note ? { note: input.note } : {}),
      ...(backsYou ? { hold: "reciprocal" as const } : checkable ? { autoAt: at + HOLD_HOURS * 3600 } : { hold: "owner" as const }),
    };
    sq.claims[claim.id] = claim;
    return claim;
  });
}

export async function reviewClaim(owner: string, id: string, approve: boolean) {
  return store.updateSquare((sq) => {
    const c = sq.claims[id];
    if (!c) throw new SquareError("No such support claim.");
    if (sq.projects[c.project]?.owner !== owner) throw new SquareError("Only the project owner can review its supporters.");
    if (c.status !== "pending") throw new SquareError("Already reviewed.");
    c.status = approve ? "approved" : "rejected";
    return c;
  });
}

export async function featureProject(owner: string, projectId: string) {
  return store.updateSquare((sq) => {
    const p = sq.projects[projectId];
    if (!p || p.owner !== owner) throw new SquareError("You can only feature your own project.");
    const at = now();
    if (ledger(sq, owner, at).available < FEATURE_COST) throw new SquareError(`A day in the bazaar costs ${FEATURE_COST} points.`);
    const taken = Object.values(sq.projects).filter((o) => o.id !== p.id && (o.featuredUntil ?? 0) > at);
    if (taken.length >= STALLS && (p.featuredUntil ?? 0) <= at) {
      const free = Math.min(...taken.map((o) => o.featuredUntil!));
      throw new SquareError(`All ${STALLS} stalls are taken. The next one frees in ${Math.ceil((free - at) / 3600)} hours.`);
    }
    sq.spends.push({ address: owner, project: p.id, points: FEATURE_COST, at });
    p.featuredUntil = Math.max(p.featuredUntil ?? 0, at) + FEATURE_HOURS * 3600;
    return p;
  });
}

export async function boostProject(owner: string, projectId: string) {
  return store.updateSquare((sq) => {
    const p = sq.projects[projectId];
    if (!p || p.owner !== owner) throw new SquareError("You can only boost your own project.");
    const at = now();
    if (ledger(sq, owner, at).available < BOOST_COST) throw new SquareError(`A boost costs ${BOOST_COST} points.`);
    sq.spends.push({ address: owner, project: p.id, points: BOOST_COST, at });
    p.boostedUntil = Math.max(p.boostedUntil ?? 0, at) + BOOST_HOURS * 3600;
    return p;
  });
}

export type SquareView = {
  projects: (SquareProject & {
    backers: string[];
    tasks: (SquareTask & { points: number; done: number; mine: ReturnType<typeof claimState> })[];
    review: (SquareClaim & { taskLabel: string; points: number })[];
  })[];
  me: (ReturnType<typeof ledger> & { verified: boolean; given: number; received: number; cap: number }) | null;
  recent: { supporter: string; project: string; name: string; points: number; at: number }[];
  rules: { cap: number; featureCost: number; featureHours: number; boostCost: number; boostHours: number; stalls: number; points: typeof POINTS };
};

/** What the page shows, from one viewer's side (or nobody's). Owners also get their review queue. */
export async function squareView(viewer?: string | null): Promise<SquareView> {
  const sq = await store.square();
  const at = now();
  const claims = Object.values(sq.claims);
  const projects = Object.values(sq.projects).filter((p) => !p.hidden).map((p) => {
    const mineOnIt = claims.filter((c) => c.project === p.id);
    const live = mineOnIt.filter((c) => c.status !== "rejected");
    return {
      ...p,
      // Sample projects point at made-up addresses; they are labelled and their links are not shown.
      links: p.sample ? [] : p.links,
      backers: [...new Set(live.map((c) => c.supporter))],
      tasks: p.tasks.map((t) => ({
        ...t, url: p.sample ? undefined : t.url, points: POINTS[t.kind],
        done: live.filter((c) => c.task === t.id && isApproved(c, at)).length,
        mine: claimState(viewer ? mineOnIt.filter((c) => c.task === t.id && c.supporter === viewer).sort((a, b) => b.at - a.at)[0] : undefined, at),
      })),
      review: viewer === p.owner
        ? mineOnIt.filter((c) => c.status === "pending" && !isApproved(c, at)).map((c) => ({ ...c, taskLabel: p.tasks.find((t) => t.id === c.task)?.label ?? "", points: pointsOf(sq, c) }))
        : [],
    };
  });
  let me: SquareView["me"] = null;
  if (viewer) {
    const own = new Set(projects.filter((p) => p.owner === viewer).map((p) => p.id));
    me = {
      ...ledger(sq, viewer, at),
      verified: Boolean(await store.github(viewer)),
      given: new Set(claims.filter((c) => c.supporter === viewer && c.status !== "rejected").map((c) => c.project)).size,
      received: new Set(claims.filter((c) => own.has(c.project) && c.status !== "rejected").map((c) => c.supporter)).size,
      cap: DAILY_CAP,
    };
  }
  const recent = claims.filter((c) => isApproved(c, at)).sort((a, b) => b.at - a.at).slice(0, 6)
    .map((c) => ({ supporter: c.supporter, project: c.project, name: sq.projects[c.project]?.name ?? "", points: pointsOf(sq, c), at: c.at }));
  return { projects, me, recent, rules: { cap: DAILY_CAP, featureCost: FEATURE_COST, featureHours: FEATURE_HOURS, boostCost: BOOST_COST, boostHours: BOOST_HOURS, stalls: STALLS, points: POINTS } };
}
