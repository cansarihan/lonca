import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { accountState, createAccount, drip, sponsorDrip } from "@/lib/server/account";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  return NextResponse.json(await accountState(address));
}

/** Testnet setup: `create` funds a new browser-wallet account; `drip` sends 5 test USDC once. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; step?: "create" | "drip" | "sponsor" } | null;
  const address = body?.address;
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  try {
    if (body?.step === "create") return NextResponse.json(await createAccount(address));
    if (body?.step === "drip") return NextResponse.json(await drip(address));
    if (body?.step === "sponsor") return NextResponse.json(await sponsorDrip(address));
    return NextResponse.json(await accountState(address));
  } catch (e) {
    const msg = e instanceof Error && e.message.includes("trustline") ? e.message : "Testnet setup failed. Try again in a moment.";
    if (!msg.includes("trustline")) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
