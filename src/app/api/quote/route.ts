import { NextResponse } from "next/server";
import { quoteXlmForUsdc } from "@/lib/server/dex";

/** ?usdc=15 → what that costs in XLM on the Stellar DEX right now. */
export async function GET(req: Request) {
  const usdc = Number(new URL(req.url).searchParams.get("usdc"));
  try {
    const q = await quoteXlmForUsdc(usdc);
    return NextResponse.json({ usdc: q.usdc, xlm: q.xlm, sendMax: Number(q.sendMax), hops: q.path.length });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "No quote." }, { status: 400 });
  }
}
