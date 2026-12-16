import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { store } from "@/lib/server/store";
import { checkSigned, proofFor, SignedError } from "@/lib/server/signed";
import { forget } from "@/lib/server/memo";

const PURPOSE = "lonca:agent";
const OWNER_PURPOSE = "lonca:agent-owner";
type Input = { name?: string; model?: string; operator?: string; description?: string; homepage?: string; owner?: string };

function clean(c: Input) {
  const name = String(c.name ?? "").trim().slice(0, 40);
  if (name.length < 2) throw new SignedError("Give the agent a name.");
  const model = String(c.model ?? "").trim().slice(0, 60);
  const operator = String(c.operator ?? "").trim().slice(0, 60);
  if (!model || !operator) throw new SignedError("Say which model the agent runs on and who operates it.");
  const description = String(c.description ?? "").trim().slice(0, 400);
  const homepage = c.homepage ? String(c.homepage).trim() : undefined;
  if (homepage && !/^https:\/\/\S+$/.test(homepage)) throw new SignedError("The homepage needs to start with https://.");
  const owner = c.owner ? String(c.owner) : undefined;
  if (owner !== undefined && !isAccount(owner)) throw new SignedError("The owner isn't an account address.");
  return { name, model, operator, description, homepage, ...(owner ? { owner } : {}) };
}

/** Registered agents and what each said about itself. */
export async function GET() {
  return NextResponse.json({ agents: await store.agentCards() }, { headers: { "access-control-allow-origin": "*" } });
}

/**
 * An agent registers or updates its card, signed with its own key. Without `signed`: the proof to sign.
 * A card naming an `owner` also needs the owner's signature (`ownerSigned`; `step: "owner"` returns
 * what to sign), so nobody can attach an agent to someone else's profile.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; card?: Input; signed?: string; ownerSigned?: string; step?: string } | null;
  if (!isAccount(body?.address) || !body.card) return NextResponse.json({ error: "Missing address or card." }, { status: 400 });
  try {
    const value = clean(body.card);
    const link = { agent: body.address };
    if (body.step === "owner") {
      if (!value.owner) throw new SignedError("The card names no owner.");
      return NextResponse.json({ xdr: proofFor(value.owner, OWNER_PURPOSE, link) });
    }
    if (!body.signed) return NextResponse.json({ xdr: proofFor(body.address, PURPOSE, value) });
    checkSigned(body.signed, body.address, PURPOSE, value);
    if (value.owner) {
      if (!body.ownerSigned) throw new SignedError("The owner has to sign for this agent too.");
      checkSigned(body.ownerSigned, value.owner, OWNER_PURPOSE, link);
    }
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
