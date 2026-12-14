import { NextResponse } from "next/server";
import { TxError } from "@/lib/server/tx";
import { submitSigned, type Extra } from "@/lib/server/submit";

/** Pay the fee for a signed Lonca transaction and submit it, or hold it for a shared account's co-signers. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as ({ xdr?: string } & Extra) | null;
  if (!body?.xdr) return NextResponse.json({ error: "Missing transaction." }, { status: 400 });
  try {
    return NextResponse.json(await submitSigned(body.xdr, { entry: body.entry, bounty: body.bounty }));
  } catch (e) {
    const msg = e instanceof TxError ? e.message : "The network refused this transaction.";
    if (!(e instanceof TxError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
