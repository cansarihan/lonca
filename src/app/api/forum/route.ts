import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { SquareError } from "@/lib/server/square";
import { cleanReply, cleanThread, FORUM_PURPOSE, forumList, forumThread, markSolved, postThread, replyTo, toggleHelpful, type ReplyInput, type ThreadInput } from "@/lib/server/forum";

/** GET: every thread, newest activity first. GET ?id=: one thread with its replies. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (id) {
    const t = await forumThread(id);
    return t ? NextResponse.json(t) : NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return NextResponse.json({ threads: await forumList() });
}

type Body =
  | { op: "thread"; thread: ThreadInput }
  | { op: "reply"; reply: ReplyInput }
  | { op: "solve"; thread: string; reply: string }
  | { op: "helpful"; thread: string; reply?: string };

/** Signed writes. Without `signed`: the proof to sign for this exact change. With it: apply it. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as (Body & { address?: string; signed?: string }) | null;
  if (!body || !isAccount(body.address)) return NextResponse.json({ error: "Sign in first." }, { status: 400 });
  const address = body.address;
  try {
    const value =
      body.op === "thread" ? { op: body.op, thread: cleanThread(body.thread ?? {}) }
      : body.op === "reply" ? { op: body.op, reply: cleanReply(body.reply ?? {}) }
      : body.op === "solve" ? { op: body.op, thread: String(body.thread), reply: String(body.reply ?? "") }
      : body.op === "helpful" ? { op: body.op, thread: String(body.thread), reply: body.reply ? String(body.reply) : undefined }
      : null;
    if (!value) return NextResponse.json({ error: "Unknown change." }, { status: 400 });
    if (!body.signed) return NextResponse.json({ xdr: proofFor(address, FORUM_PURPOSE, value) });
    checkSigned(body.signed, address, FORUM_PURPOSE, value);
    const result =
      value.op === "thread" ? await postThread(address, value.thread)
      : value.op === "reply" ? await replyTo(address, value.reply)
      : value.op === "solve" ? await markSolved(address, value.thread, value.reply)
      : await toggleHelpful(address, value.thread, value.reply);
    return NextResponse.json({ ok: true, result });
  } catch (e) {
    if (e instanceof SquareError || e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save that." }, { status: 500 });
  }
}
