import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { applyForGrant, cleanGrant, GRANT_PURPOSE, GrantError, grantsOf, type GrantInput } from "@/lib/server/grants";

/** GET ?address= : that account's applications. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  return NextResponse.json({ applications: isAccount(address) ? await grantsOf(address) : [] });
}

/** Signed: without `signed`, the proof to sign for this exact application; with it, apply. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; grant?: GrantInput; signed?: string } | null;
  if (!body || !isAccount(body.address)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  try {
    const grant = await cleanGrant(body.grant ?? {});
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, GRANT_PURPOSE, grant) });
    checkSigned(body.signed, body.address, GRANT_PURPOSE, grant);
    return NextResponse.json({ ok: true, application: await applyForGrant(body.address, grant) });
  } catch (e) {
    if (e instanceof GrantError || e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't send the application." }, { status: 500 });
  }
}
