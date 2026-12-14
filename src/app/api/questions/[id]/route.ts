import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { isAccount } from "@/lib/server/tx";
import { store } from "@/lib/server/store";
import { loadEntry } from "@/lib/server/board";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";

const PURPOSE = "lonca:question";
type Body = { address?: string; text?: string; answers?: string; signed?: string };

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return NextResponse.json({ questions: await store.questions(Number((await params).id)) });
}

/**
 * Ask a question (anyone signed in), or answer one (`answers`: question id, sponsor only).
 * Without `signed`: the proof to sign. With it: saved.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!isAccount(body?.address)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  try {
    const text = String(body.text ?? "").trim();
    if (text.length < 3 || text.length > 600) throw new SignedError("Write 3 to 600 characters.");
    const bounty = await loadEntry(id).catch(() => null);
    if (!bounty) throw new SignedError("No such bounty.");
    const list = await store.questions(id);
    const target = body.answers ? list.find((q) => q.id === body.answers) : undefined;
    if (body.answers) {
      if (!target) throw new SignedError("That question is gone.");
      if (body.address !== bounty.sponsor) throw new SignedError("Only the sponsor answers questions.");
    } else if (list.filter((q) => q.author === body.address).length >= 5) {
      throw new SignedError("You've asked five questions here already.");
    }
    const value = { bounty: id, answers: body.answers ?? null, text };
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, PURPOSE, value) });
    checkSigned(body.signed, body.address, PURPOSE, value);
    const now = new Date().toISOString();
    if (target) Object.assign(target, { answer: text, answeredAt: now });
    else list.push({ id: randomBytes(6).toString("hex"), author: body.address, text, at: now });
    await store.setQuestions(id, list);
    return NextResponse.json({ questions: list });
  } catch (e) {
    if (e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save that." }, { status: 500 });
  }
}
