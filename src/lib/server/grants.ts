import { randomUUID } from "node:crypto";
import { GRANTS } from "../grants";
import { store, type GrantApplication } from "./store";

export const GRANT_PURPOSE = "lonca:grant";
export class GrantError extends Error {}

export type GrantInput = { program?: string; project?: string; plan?: string; link?: string };

export function cleanGrant(g: GrantInput) {
  const program = GRANTS.find((p) => p.slug === g.program);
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
export async function applyForGrant(applicant: string, g: ReturnType<typeof cleanGrant>) {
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
