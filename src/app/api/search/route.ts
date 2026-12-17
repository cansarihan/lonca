import { NextResponse } from "next/server";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { Status } from "@/lib/server/lonca";
import { KIND_LABEL, short, usd } from "@/lib/format";

type Hit = { kind: "bounty" | "person" | "project"; title: string; sub: string; href: string };

/** Everything the command menu can jump to: listed bounties, named people, Forum projects. */
async function index(): Promise<Hit[]> {
  const [board, profiles, square] = await Promise.all([memo("board", 20, loadBoard), store.profiles(), store.square()]);
  const bounties: Hit[] = board.filter((b) => b.listed).map((b) => ({
    kind: "bounty", title: b.title, href: `/b/${b.id}`,
    sub: `${KIND_LABEL[b.kind]} · ${usd(b.total)} USDC · ${b.status === Status.Open ? "open" : "closed"} · ${b.sponsorName}`,
  }));
  const people: Hit[] = Object.entries(profiles).filter(([, p]) => p.name).map(([a, p]) => ({
    kind: "person", title: p.name!, href: `/u/${a}`, sub: [short(a), ...(p.skills ?? []).slice(0, 3)].join(" · "),
  }));
  const projects: Hit[] = Object.values(square.projects).filter((p) => !p.hidden).map((p) => ({ kind: "project", title: p.name, href: `/forum/p/${p.id}`, sub: p.blurb }));
  return [...bounties, ...people, ...projects];
}

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ hits: [] });
  const all = await memo("search-index", 30, index);
  const words = q.split(/\s+/);
  const score = (h: Hit) => { const t = h.title.toLowerCase(), s = h.sub.toLowerCase(); return words.every((w) => t.includes(w) || s.includes(w)) ? (t.startsWith(words[0]) ? 2 : t.includes(q) ? 1 : 0.5) : 0; };
  const hits = all.map((h) => [h, score(h)] as const).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([h]) => h);
  return NextResponse.json({ hits });
}
