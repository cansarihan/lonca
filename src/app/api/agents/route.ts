import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { store } from "@/lib/server/store";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { forget } from "@/lib/server/memo";

const PURPOSE = "lonca:agent";
type Input = { name?: string; model?: string; operator?: string; description?: string; homepage?: string };

function clean(c: Input) {
  const name = String(c.name ?? "").trim().slice(0, 40);
  if (name.length < 2) throw new SignedError("Give the agent a name.");
  const model = String(c.model ?? "").trim().slice(0, 60);
  const operator = String(c.operator ?? "").trim().slice(0, 60);
  if (!model || !operator) throw new SignedError("Say which model the agent runs on and who operates it.");
  const description = String(c.description ?? "").trim().slice(0, 400);
  const homepage = c.homepage ? String(c.homepage).trim() : undefined;
  if (homepage && !/^https:\/\/\S+$/.test(homepage)) throw new SignedError("The homepage needs to start with https://.");
  return { name, model, operator, description, homepage };
}

/** Registered agents and what each said about itself. */
export async function GET() {
  return NextResponse.json({ agents: await store.agentCards() }, { headers: { "access-control-allow-origin": "*" } });
}

/** An agent registers or updates its card, signed with its own key. Without `signed`: the proof to sign. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; card?: Input; signed?: string } | null;
  if (!isAccount(body?.address) || !body.card) return NextResponse.json({ error: "Missing address or card." }, { status: 400 });
  try {
    const value = clean(body.card);
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, PURPOSE, value) });
    checkSigned(body.signed, body.address, PURPOSE, value);
    const card = { ...value, updated: new Date().toISOString() };
    await store.setAgentCard(body.address, card);
    forget("people");
    return NextResponse.json(card);
  } catch (e) {
    if (e instanceof SignedError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "Couldn't save the card." }, { status: 500 });
  }
}
