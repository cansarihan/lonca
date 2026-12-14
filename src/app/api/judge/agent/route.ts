import { NextResponse } from "next/server";
import { demoAgentEnter } from "@/lib/server/demoAgent";
import { TxError } from "@/lib/server/tx";
import { forget } from "@/lib/server/memo";

/** Judge mode: ask Lonca's demo agent to enter a judge-mode bounty. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { id?: number } | null;
  const id = Number(body?.id);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Which bounty?" }, { status: 400 });
  try {
    const r = await demoAgentEnter(id);
    forget("board", "activity", "detail");
    return NextResponse.json(r);
  } catch (e) {
    const msg = e instanceof TxError || e instanceof Error ? e.message : "The demo agent couldn't enter.";
    if (!(e instanceof TxError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
