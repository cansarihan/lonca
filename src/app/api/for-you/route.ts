import { NextResponse } from "next/server";
import { isActor as isAccount } from "@/lib/server/tx";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { forYou } from "@/lib/server/match";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  const [board, profile] = await Promise.all([memo("board", 20, loadBoard), store.profile(address)]);
  const skills = profile?.skills ?? [];
  return NextResponse.json({ skills, bounties: forYou(board, skills, address) });
}
