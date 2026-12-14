import { NextResponse } from "next/server";
import { lastPrice } from "@/lib/server/reflector";
import { FIAT } from "@/lib/server/tx";
import { memo } from "@/lib/server/memo";

/** ?c=BRL → Reflector's latest USD price for one unit, the same feed the contract reads. */
export async function GET(req: Request) {
  const c = new URL(req.url).searchParams.get("c") ?? "";
  if (!(FIAT as readonly string[]).includes(c)) return NextResponse.json({ error: "No Reflector feed for that currency." }, { status: 400 });
  const p = await memo(`fx:${c}`, 60, () => lastPrice(c)).catch(() => null);
  if (!p) return NextResponse.json({ error: "Reflector has no price right now." }, { status: 503 });
  return NextResponse.json({ currency: c, usdPerUnit: p.usdPerUnit, at: p.timestamp });
}
