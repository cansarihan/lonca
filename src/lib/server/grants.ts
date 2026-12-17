import { randomUUID } from "node:crypto";
import { MILESTONES } from "../grants";
import { USDC } from "./testnet";
import { store, type GrantApplication } from "./store";

export const GRANT_PURPOSE = "lonca:grant";
export class GrantError extends Error {}

export type GrantInput = { program?: string; project?: string; plan?: string; link?: string };

export async function cleanGrant(g: GrantInput) {
  const program = (await store.programs()).find((p) => p.slug === g.program);
  if (!program) throw new GrantError("Pick a grant program.");
  if (!program.open) throw new GrantError("That program isn't taking applications yet.");
  const project = String(g.project ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
  const plan = String(g.plan ?? "").trim().slice(0, 1500);
  const raw = String(g.link ?? "").trim();
  if (project.length < 2) throw new GrantError("Name your project.");
  if (plan.length < 60) throw new GrantError("Say what you'll build in at least 60 characters, so the reviewers can judge it.");
  let link: string;
  try { const u = new URL(raw); if (u.protocol !== "https:") throw 0; link = u.toString().slice(0, 300); }
  catch { throw new GrantError("Add a link to the code or a demo, starting with https://."); }
  return { program: program.slug, project, plan, link };
}

/** One open application per program per account. */
export async function applyForGrant(applicant: string, g: Awaited<ReturnType<typeof cleanGrant>>) {
  const app: GrantApplication = { id: randomUUID().slice(0, 10), applicant, ...g, at: Math.floor(Date.now() / 1000), status: "received" };
  return store.addGrant(app, (all) => {
    if (all.some((a) => a.applicant === applicant && a.program === g.program && a.status !== "declined")) {
      throw new GrantError("You already applied to this program. The reviewers will reply on your notifications page.");
    }
  });
}

export async function grantsOf(applicant: string) {
  return (await store.grants()).filter((a) => a.applicant === applicant).sort((a, b) => b.at - a.at);
}

export const REVIEW_PURPOSE = "lonca:grant-review";

/** Accounts that review grant applications, from GRANT_REVIEWERS (comma-separated G-addresses). */
export function reviewers(): string[] {
  return (process.env.GRANT_REVIEWERS ?? "").split(",").map((a) => a.trim()).filter(Boolean);
}
/** Admins review grants too. */
export const isReviewer = (a: string) => reviewers().includes(a) || (process.env.ADMIN_ADDRESSES ?? "").split(",").map((x) => x.trim()).includes(a);

export type ReviewInput = { id?: string; status?: GrantApplication["status"]; paid?: { milestone?: number; tx?: string } };

export function cleanReview(r: ReviewInput) {
  const id = String(r.id ?? "");
  if (!/^[\w-]{4,20}$/.test(id)) throw new GrantError("No such application.");
  if (r.paid) {
    const milestone = Number(r.paid.milestone);
    const tx = String(r.paid.tx ?? "");
    if (!MILESTONES[milestone]) throw new GrantError("Pick a milestone.");
    if (!/^[0-9a-f]{64}$/.test(tx)) throw new GrantError("That isn't a transaction hash.");
    return { id, paid: { milestone, tx } };
  }
  const status = r.status;
  if (!status || !["received", "shortlisted", "approved", "declined"].includes(status)) throw new GrantError("Pick a status.");
  return { id, status };
}

/** The USDC the transaction sent from `from` to `to`, read from Horizon; 0 if none. */
async function paidOnChain(tx: string, from: string, to: string) {
  const base = process.env.STELLAR_HORIZON_URL ?? "https://horizon-testnet.stellar.org";
  const r = await fetch(`${base}/transactions/${tx}/operations?limit=50`, { cache: "no-store" });
  if (!r.ok) return 0;
  const ops = ((await r.json()) as { _embedded: { records: { type: string; from?: string; to?: string; asset_code?: string; asset_issuer?: string; amount?: string; source_account?: string }[] } })._embedded.records;
  return ops.filter((o) => o.type === "payment" && (o.from ?? o.source_account) === from && o.to === to && o.asset_code === USDC.code && o.asset_issuer === USDC.getIssuer())
    .reduce((a, o) => a + Number(o.amount), 0);
}

/** A reviewer moves an application along, or records a milestone payment they sent. */
export async function review(by: string, r: ReturnType<typeof cleanReview>) {
  if (!isReviewer(by)) throw new GrantError("Only grant reviewers can do that.");
  if ("paid" in r && r.paid) {
    const app = (await store.grants()).find((a) => a.id === r.id);
    if (!app) throw new GrantError("No such application.");
    const amount = await paidOnChain(r.paid.tx, by, app.applicant);
    if (!(amount > 0)) throw new GrantError("That transaction doesn't pay USDC from you to the applicant.");
    return store.updateGrant(r.id, (a) => {
      if (a.status !== "approved") throw new GrantError("Approve the application before paying a milestone.");
      if ((a.paid ?? []).some((p) => p.milestone === r.paid.milestone || p.tx === r.paid.tx)) throw new GrantError("That milestone is already recorded.");
      a.paid = [...(a.paid ?? []), { milestone: r.paid.milestone, amount, tx: r.paid.tx, by, at: Math.floor(Date.now() / 1000) }];
    });
  }
  return store.updateGrant(r.id, (a) => {
    if ((a.paid ?? []).length && r.status !== "approved") throw new GrantError("A paid application stays approved.");
    a.status = r.status!;
    a.reviewedBy = by;
  });
}
