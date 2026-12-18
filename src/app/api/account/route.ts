import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { isSmart, smartDrip, walletState } from "@/lib/server/smart";
import { accountState, drip, onboardingTx, sponsorDrip, xlmDrip } from "@/lib/server/account";
import { clientIp, LimitError, take } from "@/lib/server/limits";
import { store } from "@/lib/server/store";
import { ProofError, verifyGist } from "@/lib/server/githubProof";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (isSmart(address)) return NextResponse.json({ ...(await walletState(address)), github: (await store.github(address)) ?? null });
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  return NextResponse.json({ ...(await accountState(address)), github: (await store.github(address)) ?? null });
}

/**
 * `onboard` returns a transaction, already signed by Lonca, that opens the account and
 * its USDC trustline with Lonca sponsoring the reserves; sign it and post it to
 * /api/tx/send. `drip` sends 5 test USDC once, `sponsor` 30 once.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { address?: string; step?: "onboard" | "drip" | "sponsor" | "xlm" | "github"; gist?: string } | null;
  const address = body?.address;
  const smart = isSmart(address);
  if (!smart && !isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  const ip = clientIp(req);
  try {
    if (smart) {
      // A smart wallet has no trustline to open; it only gets test USDC, as a token transfer.
      if (body?.step === "drip") { take("drip", ip); return NextResponse.json(await smartDrip(address, "entry")); }
      if (body?.step === "sponsor") { take("sponsor", ip); return NextResponse.json(await smartDrip(address, "sponsor")); }
      if (body?.step === "github") return NextResponse.json(await verifyGist(address, String(body.gist ?? "")));
      return NextResponse.json(await walletState(address));
    }
    if (body?.step === "github") return NextResponse.json(await verifyGist(address, String(body.gist ?? "")));
    if (body?.step === "onboard") { take("onboard", ip); return NextResponse.json({ xdr: await onboardingTx(address) }); }
    if (body?.step === "drip") { take("drip", ip); return NextResponse.json(await drip(address)); }
    if (body?.step === "sponsor") {
      if (!(await store.github(address))) take("sponsor", ip);
      return NextResponse.json(await sponsorDrip(address));
    }
    if (body?.step === "xlm") return NextResponse.json(await xlmDrip(address));
    return NextResponse.json(await accountState(address));
  } catch (e) {
    if (e instanceof LimitError) return NextResponse.json({ error: e.message, limit: true }, { status: 429 });
    if (e instanceof ProofError) return NextResponse.json({ error: e.message }, { status: 400 });
    const msg = e instanceof Error && e.message.includes("trustline") ? e.message : "Testnet setup failed. Try again in a moment.";
    if (!msg.includes("trustline")) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
