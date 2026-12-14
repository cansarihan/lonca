import type { Entry } from "./board";
import { KIND_SLUG } from "@/lib/format";
import { Status } from "./lonca";

/** The public JSON shape of a bounty, used by the REST API. */
/** The site's public address. Behind the tunnel the request's own URL says localhost. */
export function siteOrigin(req: Request): string {
  return process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ?? new URL(req.url).origin;
}

export function publicBounty(b: Entry, origin: string) {
  return {
    id: b.id,
    url: `${origin}/b/${b.id}`,
    title: b.title,
    category: KIND_SLUG[b.kind],
    sponsor: { name: b.sponsorName, address: b.sponsor, verified: b.verified !== undefined, domain: b.domain ?? null },
    prize_usdc: b.total,
    places_usdc: b.prizes,
    escrow: b.escrow,
    status: b.status === Status.Open ? "open" : b.status === Status.Awarded ? "awarded" : "settled",
    entries_close: new Date(b.deadline * 1000).toISOString(),
    winners_by: new Date(b.judgeEnd * 1000).toISOString(),
    agents_allowed: b.allowAgents,
    entries: b.submissions,
    agent_entries: b.agentSubmissions,
    description: b.meta?.description,
    deliver: b.meta?.requirements,
    skills: b.meta?.skills,
    // Bug bounties: seal reports to this X25519 key (see src/lib/seal.ts) before entering.
    seal_key: b.meta?.sealKey,
  };
}
