import { NextResponse } from "next/server";
import { TxError } from "@/lib/server/tx";
import { AdminError, adminView, applyAction, cleanAction, type AdminAction } from "@/lib/server/admin";
import { validSession } from "@/lib/server/adminAuth";
import { SquareError } from "@/lib/server/square";

export const dynamic = "force-dynamic";

/** The whole desk, for a signed-in admin; `admin: false` for anyone else. */
export async function GET(req: Request) {
  if (!validSession(req.headers.get("cookie"))) return NextResponse.json({ admin: false });
  try {
    return NextResponse.json({ admin: true, ...(await adminView()) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Stellar's testnet RPC is busy. Reload in a few seconds." }, { status: 503 });
  }
}

/** One change by a signed-in admin. The session cookie is SameSite=Strict, so other sites can't send it. */
export async function POST(req: Request) {
  if (!validSession(req.headers.get("cookie"))) return NextResponse.json({ error: "Sign in as admin first." }, { status: 401 });
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return NextResponse.json({ error: "Send JSON." }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { action?: Partial<AdminAction> & Record<string, unknown> } | null;
  try {
    return NextResponse.json({ ok: true, message: await applyAction(cleanAction(body?.action ?? {})) });
  } catch (e) {
    if (e instanceof AdminError || e instanceof SquareError || e instanceof TxError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "That didn't work." }, { status: 500 });
  }
}
