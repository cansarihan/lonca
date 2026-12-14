import { NextResponse } from "next/server";
import { loadEntry } from "@/lib/server/board";
import { publicBounty, siteOrigin } from "@/lib/server/public";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const n = Number((await params).id);
  const b = Number.isInteger(n) && n > 0 ? await loadEntry(n).catch(() => null) : null;
  const headers = { "access-control-allow-origin": "*" };
  if (!b) return NextResponse.json({ error: "No such bounty." }, { status: 404, headers });
  return NextResponse.json(publicBounty(b, siteOrigin(req)), { headers });
}
