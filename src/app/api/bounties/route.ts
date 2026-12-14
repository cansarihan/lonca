import { NextResponse } from "next/server";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { publicBounty, siteOrigin } from "@/lib/server/public";

/** Public read API: every bounty with its prize, escrow and deadline. CORS-open. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const status = url.searchParams.get("status");
  const board = await memo("board", 20, loadBoard);
  const out = board
    .filter((b) => b.listed)
    .map((b) => publicBounty(b, siteOrigin(req)))
    .filter((b) => !status || b.status === status);
  return NextResponse.json({ bounties: out }, { headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=20" } });
}
