import { isActor as isAccount } from "@/lib/server/tx";
import { readAvatar } from "@/lib/server/profile";

export async function GET(_req: Request, { params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const a = isAccount(address) ? await readAvatar(address) : null;
  if (!a) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(a.body), {
    headers: { "content-type": a.type, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
