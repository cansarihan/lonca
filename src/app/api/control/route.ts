import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { controlOf } from "@/lib/server/multisig";

/** An account's signers and the approvals its payments and contract calls need. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  return NextResponse.json((await controlOf(address)) ?? { threshold: 1, signers: [] });
}
