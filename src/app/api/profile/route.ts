import { NextResponse } from "next/server";
import { isAccount, isActor } from "@/lib/server/tx";
import { store } from "@/lib/server/store";
import { avatarUrl, cleanProfile, profileDigest, ProfileError, proofTx, saveProfile, type ProfileInput } from "@/lib/server/profile";
import { forget } from "@/lib/server/memo";

/** GET ?address= : the public profile. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isActor(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  const p = await store.profile(address);
  return NextResponse.json({ ...p, avatarUrl: avatarUrl(address, p) });
}

type Body = { address?: string; profile?: ProfileInput; signed?: string };

/**
 * POST without `signed`: returns the proof to sign for this exact change.
 * POST with `signed`: checks the signature and saves.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!isAccount(body?.address) || !body.profile) return NextResponse.json({ error: "Missing address or profile." }, { status: 400 });
  try {
    if (!body.signed) {
      const tx = proofTx(body.address, profileDigest(cleanProfile(body.profile)));
      return NextResponse.json({ xdr: tx.toXDR() });
    }
    const p = await saveProfile(body.address, body.profile, body.signed);
    forget("board", "detail", "people");
    return NextResponse.json({ ...p, avatarUrl: avatarUrl(body.address, p) });
  } catch (e) {
    if (e instanceof ProfileError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save the profile." }, { status: 500 });
  }
}
