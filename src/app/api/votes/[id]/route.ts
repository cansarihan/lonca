import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { store } from "@/lib/server/store";
import { loadDetail } from "@/lib/server/board";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { accountState } from "@/lib/server/account";
import { Kind } from "@/lib/server/lonca";

const PURPOSE = "lonca:vote";

/**
 * People's choice: once entries close, any account that exists on chain can back one entry.
 * It carries no money and changes nothing in the contract; it's a signal next to the sponsor's pick.
 * One vote per account per bounty, changeable; nobody votes for themselves or on bug reports.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const body = (await req.json().catch(() => null)) as { address?: string; entrant?: string; signed?: string } | null;
  if (!isAccount(body?.address) || !isAccount(body.entrant)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  try {
    const d = await loadDetail(id).catch(() => null);
    if (!d) throw new SignedError("No such bounty.");
    if (d.kind === Kind.Bug) throw new SignedError("Bug reports aren't voted on.");
    if (Date.now() / 1000 < d.deadline) throw new SignedError("Voting opens when entries close.");
    const entry = d.entries.find((e) => e.address === body.entrant);
    if (!entry || entry.submission.rejected) throw new SignedError("That entry can't receive votes.");
    if (body.entrant === body.address || entry.submission.team?.some((m: { to: string }) => m.to === body.address)) throw new SignedError("You can't vote for your own entry.");
    if (body.address === d.sponsor) throw new SignedError("The sponsor picks winners; the vote is for everyone else.");
    const value = { bounty: id, entrant: body.entrant };
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, PURPOSE, value) });
    checkSigned(body.signed, body.address, PURPOSE, value);
    if (!(await accountState(body.address)).exists) throw new SignedError("Only accounts that exist on Stellar can vote.");
    await store.setVote(id, body.address, body.entrant);
    return NextResponse.json({ votes: await store.votes(id) });
  } catch (e) {
    if (e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save the vote." }, { status: 500 });
  }
}
