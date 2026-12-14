import { NextResponse } from "next/server";
import { loadDetail } from "@/lib/server/board";
import { isSealed } from "@/lib/seal";

/** A bug bounty's sealed reports. Ciphertext only: the sponsor's wallet opens them in the browser. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const n = Number((await params).id);
  const d = Number.isInteger(n) && n > 0 ? await loadDetail(n).catch(() => null) : null;
  if (!d) return NextResponse.json({ error: "No such bounty." }, { status: 404 });
  const reports = d.entries
    .filter((e) => isSealed(e.meta?.note))
    .map((e) => ({ address: e.address, at: Number(e.submission.at), sealed: e.meta!.note! }));
  return NextResponse.json({ sealKey: d.meta?.sealKey ?? null, reports });
}
