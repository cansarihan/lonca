import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { cleanReview, GrantError, isReviewer, review, REVIEW_PURPOSE, type ReviewInput } from "@/lib/server/grants";
import { store } from "@/lib/server/store";

/** GET ?address= : every application, for a reviewer; `reviewer: false` for anyone else. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address) || !isReviewer(address)) return NextResponse.json({ reviewer: false, applications: [] });
  const all = (await store.grants()).sort((a, b) => b.at - a.at);
  return NextResponse.json({ reviewer: true, applications: all, programs: await store.programs() });
}

/** Signed: change an application's status, or record a milestone payment. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; review?: ReviewInput; signed?: string } | null;
  if (!body || !isAccount(body.address)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  try {
    const r = cleanReview(body.review ?? {});
    if (!isReviewer(body.address)) throw new GrantError("Only grant reviewers can do that.");
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, REVIEW_PURPOSE, r) });
    checkSigned(body.signed, body.address, REVIEW_PURPOSE, r);
    return NextResponse.json({ ok: true, application: await review(body.address, r) });
  } catch (e) {
    if (e instanceof GrantError || e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save that." }, { status: 500 });
  }
}
