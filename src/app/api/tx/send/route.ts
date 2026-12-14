import { NextResponse } from "next/server";
import { entryHash, send, TxError } from "@/lib/server/tx";
import { contractId } from "@/lib/server/lonca";
import { store } from "@/lib/server/store";
import { forget } from "@/lib/server/memo";

type Body = { xdr?: string; entry?: { link?: string; note?: string; agentName?: string } };

/** Pay the fee for a signed Lonca transaction and submit it. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body?.xdr) return NextResponse.json({ error: "Missing transaction." }, { status: 400 });
  try {
    const sent = await send(body.xdr);
    if (sent.method === "submit" && body.entry) {
      // Keep the link only if it is what the chain committed to.
      const [id, submitter, hash] = sent.args as [bigint, string, Buffer];
      if (Buffer.from(hash).equals(entryHash(body.entry.link, body.entry.note))) {
        const { link, note, agentName } = body.entry;
        await store.setSubmission(contractId(), id, submitter, { link, note, agentName: agentName?.slice(0, 40) });
      }
    }
    if (sent.method !== "trust") forget("board", "activity", "detail");
    return NextResponse.json({ hash: sent.hash });
  } catch (e) {
    const msg = e instanceof TxError ? e.message : "The network refused this transaction.";
    if (!(e instanceof TxError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
