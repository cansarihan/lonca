import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { store } from "@/lib/server/store";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { cleanEvent, EVENT_PURPOSE, saveEvent, type EventInput } from "@/lib/server/events";

export async function GET() {
  return NextResponse.json({ events: await store.events() }, { headers: { "access-control-allow-origin": "*" } });
}

/** Without `signed`: the proof to sign. With it: create or update the event. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; event?: EventInput; signed?: string } | null;
  if (!isAccount(body?.address) || !body.event) return NextResponse.json({ error: "Missing address or event." }, { status: 400 });
  try {
    const value = cleanEvent(body.event);
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, EVENT_PURPOSE, value) });
    checkSigned(body.signed, body.address, EVENT_PURPOSE, value);
    return NextResponse.json(await saveEvent(body.address, value));
  } catch (e) {
    if (e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save the event." }, { status: 500 });
  }
}
