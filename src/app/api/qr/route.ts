import { isAccount } from "@/lib/server/tx";
import { payUri, qrSvg } from "@/lib/server/sep7";

/** QR for a SEP-7 USDC payment to a Stellar account: ?to=G...&amount=10 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const to = q.get("to");
  if (!isAccount(to)) return new Response("Not an account address.", { status: 400 });
  const amount = Number(q.get("amount")) || undefined;
  const uri = payUri(to, { amount: amount && amount > 0 && amount < 1e6 ? amount : undefined, msg: "Add USDC to your Lonca account" });
  if (q.get("format") === "uri") return Response.json({ uri });
  return new Response(await qrSvg(uri), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=3600", "x-sep7-uri": uri } });
}
