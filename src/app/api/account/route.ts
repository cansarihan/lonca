import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { USDC, friendbot, horizon } from "@/lib/server/testnet";
import { dripUsdc } from "@/lib/server/platform";
import { store } from "@/lib/server/store";

type State = { exists: boolean; trusts: boolean; usdc: number };

async function state(address: string): Promise<State> {
  try {
    const acct = await horizon().loadAccount(address);
    const line = acct.balances.find((b) => "asset_code" in b && b.asset_code === USDC.code && b.asset_issuer === USDC.issuer);
    return { exists: true, trusts: Boolean(line), usdc: line ? Number(line.balance) : 0 };
  } catch {
    return { exists: false, trusts: false, usdc: 0 };
  }
}

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  return NextResponse.json(await state(address));
}

/**
 * Testnet setup. `create` funds a new browser-wallet account with friendbot (Cavos
 * creates its own accounts, so it never asks). `drip` sends 5 test USDC once per
 * account, enough to post bonds while trying the app.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; step?: "create" | "drip" } | null;
  const address = body?.address;
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  const now = await state(address);
  try {
    if (body?.step === "create" && !now.exists) await friendbot(address);
    if (body?.step === "drip") {
      if (!now.trusts) return NextResponse.json({ error: "Add the USDC trustline first." }, { status: 400 });
      if (now.usdc < 2 && (await store.claimDrip(address))) await dripUsdc(address, "5");
    }
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Testnet setup failed. Try again in a moment." }, { status: 502 });
  }
  return NextResponse.json(await state(address));
}
