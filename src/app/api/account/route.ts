import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { accountState, drip, onboardingTx, sponsorDrip, xlmDrip } from "@/lib/server/account";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  return NextResponse.json(await accountState(address));
}

/**
 * `onboard` returns a transaction, already signed by Lonca, that opens the account and
 * its USDC trustline with Lonca sponsoring the reserves; sign it and post it to
 * /api/tx/send. `drip` sends 5 test USDC once, `sponsor` 30 once.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; step?: "onboard" | "drip" | "sponsor" | "xlm" } | null;
  const address = body?.address;
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  try {
    if (body?.step === "onboard") return NextResponse.json({ xdr: await onboardingTx(address) });
    if (body?.step === "drip") return NextResponse.json(await drip(address));
    if (body?.step === "sponsor") return NextResponse.json(await sponsorDrip(address));
    if (body?.step === "xlm") return NextResponse.json(await xlmDrip(address));
    return NextResponse.json(await accountState(address));
  } catch (e) {
    const msg = e instanceof Error && e.message.includes("trustline") ? e.message : "Testnet setup failed. Try again in a moment.";
    if (!msg.includes("trustline")) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
