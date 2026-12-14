import { NextResponse } from "next/server";
import { build, TxError, type Action } from "@/lib/server/tx";

/** Build an unsigned transaction for the caller's wallet to sign. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { source?: string; action?: Action } | null;
  if (!body?.source || !body.action) return NextResponse.json({ error: "Missing source or action." }, { status: 400 });
  try {
    return NextResponse.json(await build(body.source, body.action));
  } catch (e) {
    const msg = e instanceof TxError ? e.message : "Couldn't build the transaction.";
    if (!(e instanceof TxError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
