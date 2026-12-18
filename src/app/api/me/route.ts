import { NextResponse } from "next/server";
import { isActor as isAccount } from "@/lib/server/tx";
import { loadBoard, loadMine } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  const board = await memo("board", 20, loadBoard);
  return NextResponse.json(await loadMine(address, board));
}
