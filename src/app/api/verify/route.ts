import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { check } from "@/lib/server/sep1";
import { forget } from "@/lib/server/memo";

/** SEP-1 check for one account, uncached, with the reason when it fails. */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  forget(`sep1:${address}`, "board", "detail");
  return NextResponse.json(await check(address));
}
