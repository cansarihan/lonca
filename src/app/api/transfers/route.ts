import { NextResponse } from "next/server";
import { isAccount } from "@/lib/server/tx";
import { isSmart } from "@/lib/server/smart";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { loadTransfers } from "@/lib/server/transfers";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  // A smart wallet's history lives in contract events, not on Horizon; the bounty pages show it.
  if (isSmart(address)) return NextResponse.json({ transfers: [] });
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  const board = await memo("board", 20, loadBoard);
  try {
    return NextResponse.json({ transfers: await loadTransfers(address, board) });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Couldn't read the account's history right now." }, { status: 502 });
  }
}
