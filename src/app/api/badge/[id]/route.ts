import { loadEntry } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { Status } from "@/lib/server/lonca";
import { usd } from "@/lib/format";

/** A README badge: "lonca | 30 USDC locked". Paste it next to the issue it pays for. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const n = Number((await params).id);
  const b = Number.isInteger(n) && n > 0 ? await memo(`badge:${n}`, 60, () => loadEntry(n)).catch(() => null) : null;
  const right = !b ? "not found" : b.status === Status.Open ? `${usd(b.total)} USDC locked` : `${usd(b.total)} USDC paid`;
  const color = !b ? "#9a9590" : b.status === Status.Open ? "#e89a1f" : "#2f8f5b";
  const w = (s: string) => Math.round(s.length * 6.6 + 16);
  const lw = w("lonca bounty"), rw = w(right);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + rw}" height="20" role="img" aria-label="lonca bounty: ${right}">
<title>lonca bounty: ${right}</title>
<clipPath id="r"><rect width="${lw + rw}" height="20" rx="4"/></clipPath>
<g clip-path="url(#r)"><rect width="${lw}" height="20" fill="#121110"/><rect x="${lw}" width="${rw}" height="20" fill="${color}"/></g>
<g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">
<text x="${lw / 2}" y="14">lonca bounty</text><text x="${lw + rw / 2}" y="14">${right}</text></g></svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=60" } });
}
