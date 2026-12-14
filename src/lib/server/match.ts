/** "Bounties for you": open bounties ranked by overlap with a profile's skills. */
import type { Entry } from "./board";
import { Status } from "./lonca";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ğüşöçıİ+#.]+/g, " ").trim();

export function forYou(board: Entry[], skills: string[], address: string, limit = 5) {
  const label = new Map(skills.map((s) => [norm(s), s]));
  const mine = [...label.keys()].filter(Boolean);
  if (mine.length === 0) return [];
  const now = Date.now() / 1000;
  return board
    .filter((b) => b.listed && b.status === Status.Open && b.deadline > now && b.sponsor !== address && !b.entrants.some((e) => e.address === address))
    .map((b) => {
      const tags = (b.meta?.skills ?? []).map(norm);
      const text = norm(`${b.title} ${b.meta?.description ?? ""}`);
      const matched = mine.filter((s) => tags.some((t) => t === s || t.includes(s) || s.includes(t)));
      const mentioned = mine.filter((s) => !matched.includes(s) && s.length > 2 && text.includes(s));
      return { b, matched, score: matched.length * 3 + mentioned.length };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || y.b.total - x.b.total)
    .slice(0, limit)
    .map((x) => ({ id: x.b.id, title: x.b.title, sponsor: x.b.sponsorName, total: x.b.total, deadline: x.b.deadline, matched: x.matched.map((m) => label.get(m) ?? m) }));
}
