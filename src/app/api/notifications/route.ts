import { NextResponse } from "next/server";
import { isActor as isAccount } from "@/lib/server/tx";
import { notificationsFor } from "@/lib/server/notifications";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!isAccount(address)) return NextResponse.json({ error: "Not an account address." }, { status: 400 });
  return NextResponse.json({ notes: await notificationsFor(address) });
}
