import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { boostProject, claimTask, cleanClaim, cleanProject, featureProject, reviewClaim, SQUARE_PURPOSE, SquareError, saveProject, squareView, type ClaimInput, type ProjectInput } from "@/lib/server/square";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  return NextResponse.json(await squareView(isAccount(address) ? address : null));
}

type Body =
  | { op: "project"; id?: string; project: ProjectInput }
  | { op: "claim"; claim: ClaimInput }
  | { op: "review"; claim: string; approve: boolean }
  | { op: "feature"; project: string }
  | { op: "boost"; project: string };

/** Signed writes. Without `signed`: the proof to sign for this exact change. With it: apply the change. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as (Body & { address?: string; signed?: string }) | null;
  if (!body || !isAccount(body.address)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  const address = body.address;
  try {
    const value =
      body.op === "project" ? { op: body.op, id: body.id ? String(body.id) : undefined, project: cleanProject(body.project ?? {}) }
      : body.op === "claim" ? { op: body.op, claim: cleanClaim(body.claim ?? {}) }
      : body.op === "review" ? { op: body.op, claim: String(body.claim), approve: Boolean(body.approve) }
      : body.op === "feature" || body.op === "boost" ? { op: body.op, project: String(body.project) }
      : null;
    if (!value) return NextResponse.json({ error: "Unknown change." }, { status: 400 });
    if (!body.signed) return NextResponse.json({ xdr: proofFor(address, SQUARE_PURPOSE, value) });
    checkSigned(body.signed, address, SQUARE_PURPOSE, value);
    const result =
      value.op === "project" ? await saveProject(address, value.project, value.id)
      : value.op === "claim" ? await claimTask(address, value.claim)
      : value.op === "review" ? await reviewClaim(address, value.claim, value.approve)
      : value.op === "boost" ? await boostProject(address, value.project)
      : await featureProject(address, value.project);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    if (e instanceof SquareError || e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save that change." }, { status: 500 });
  }
}
