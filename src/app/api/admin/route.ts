import { NextResponse } from "next/server";
import { isAccount, TxError } from "@/lib/server/tx";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { ADMIN_PURPOSE, AdminError, adminView, applyAction, cleanAction, isAdmin, type AdminAction } from "@/lib/server/admin";
import { SquareError } from "@/lib/server/square";

export const dynamic = "force-dynamic";

/** GET ?address= : the whole desk for an admin; `admin: false` for anyone else. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address) || !isAdmin(address)) return NextResponse.json({ admin: false });
  try {
    return NextResponse.json({ admin: true, ...(await adminView()) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Stellar's testnet RPC is busy. Reload in a few seconds." }, { status: 503 });
  }
}

/** Signed by an admin: one change, checked against the exact action that was signed. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; action?: Partial<AdminAction> & Record<string, unknown>; signed?: string } | null;
  if (!body || !isAccount(body.address)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  try {
    if (!isAdmin(body.address)) throw new AdminError("Only admins can do that.");
    const action = cleanAction(body.action ?? {});
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, ADMIN_PURPOSE, action) });
    checkSigned(body.signed, body.address, ADMIN_PURPOSE, action);
    return NextResponse.json({ ok: true, message: await applyAction(action) });
  } catch (e) {
    if (e instanceof AdminError || e instanceof SignedError || e instanceof SquareError || e instanceof TxError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "That didn't work." }, { status: 500 });
  }
}
