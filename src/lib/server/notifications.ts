/**
 * Notifications are derived, not stored: contract events, answered questions, Square reviews and
 * grant replies, read from the chain and the store for one address. Read state lives in the
 * browser, so there is nothing to sync or leak.
 */
import { loadBoard, loadEvents } from "./board";
import { forYou } from "./match";
import { memo } from "./memo";
import { store } from "./store";
import { usd } from "../format";

export type NoteKind = "won" | "entry" | "answer" | "sponsor" | "match" | "grant" | "square";
export type Note = { id: string; kind: NoteKind; title: string; sub: string; href: string; at: number };

const WEEK = 7 * 86_400;

export async function notificationsFor(me: string): Promise<Note[]> {
  const [board, events, profile, grants, square, forum] = await Promise.all([
    memo("board", 20, loadBoard), loadEvents(), store.profile(me), store.grants(), store.square(), store.forum(),
  ]);
  const byId = new Map(board.map((b) => [b.id, b]));
  const title = (id: number) => byId.get(id)?.title ?? `Bounty #${id}`;
  const mineEntered = new Set(events.filter((e) => e.kind === "submitted" && e.who === me).map((e) => e.id));
  const mineFunded = new Set(board.filter((b) => b.sponsor === me).map((b) => b.id));
  const notes: Note[] = [];
  const push = (n: Note) => notes.push(n);

  for (const e of events) {
    const href = `/b/${e.id}`;
    const key = `${e.kind}:${e.id}:${e.tx}:${e.who ?? ""}`;
    if (e.kind === "paid" && e.who === me) push({ id: key, kind: "won", title: `You won ${usd(e.amount ?? 0)} USDC${e.rank ? `, place ${e.rank}` : ""}`, sub: `${title(e.id)}. The contract sent it to your wallet.`, href, at: e.at });
    else if (e.kind === "submitted" && e.who === me) push({ id: key, kind: "entry", title: "Your entry is in", sub: title(e.id), href, at: e.at });
    else if (e.kind === "rejected" && e.who === me) push({ id: key, kind: "entry", title: "Your entry was marked as spam", sub: `${title(e.id)}. You can appeal on the bounty page.`, href, at: e.at });
    else if (e.kind === "resolved" && e.who === me) push({ id: key, kind: "entry", title: e.overturned ? "Your appeal won: the spam mark is gone" : "Your appeal was turned down", sub: title(e.id), href, at: e.at });
    else if (e.kind === "extended" && mineEntered.has(e.id)) push({ id: key, kind: "entry", title: "A bounty you entered got more time", sub: title(e.id), href, at: e.at });
    else if (e.kind === "submitted" && mineFunded.has(e.id) && e.who !== me) push({ id: key, kind: "sponsor", title: e.agent ? "An agent entered your bounty" : "New entry on your bounty", sub: title(e.id), href, at: e.at });
    else if (e.kind === "paid" && mineFunded.has(e.id)) push({ id: key, kind: "sponsor", title: `Paid ${usd(e.amount ?? 0)} USDC to a winner`, sub: title(e.id), href, at: e.at });
  }

  // Questions: answers to mine, and new questions on bounties I funded.
  const relevant = board.filter((b) => mineFunded.has(b.id) || mineEntered.has(b.id) || b.listed);
  for (const b of relevant) {
    for (const q of await store.questions(b.id)) {
      const asked = Math.floor(Date.parse(q.at) / 1000);
      if (q.author === me && q.answer && q.answeredAt) push({ id: `answer:${b.id}:${q.id}`, kind: "answer", title: "The sponsor answered your question", sub: b.title, href: `/b/${b.id}#questions`, at: Math.floor(Date.parse(q.answeredAt) / 1000) });
      if (mineFunded.has(b.id) && q.author !== me && !q.answer) push({ id: `ask:${b.id}:${q.id}`, kind: "sponsor", title: "Someone asked about your bounty", sub: `${b.title}: “${q.text.slice(0, 80)}”`, href: `/b/${b.id}#questions`, at: asked });
    }
  }

  // New bounties that match the skills on my profile.
  const created = new Map(events.filter((e) => e.kind === "created").map((e) => [e.id, e.at]));
  const now = Math.floor(Date.now() / 1000);
  for (const m of forYou(board, profile?.skills ?? [], me, 8)) {
    const at = created.get(m.id) ?? now;
    if (now - at < WEEK * 2) push({ id: `match:${m.id}`, kind: "match", title: "A new bounty fits your skills", sub: m.title, href: `/b/${m.id}`, at });
  }

  const programs = await store.programs();
  for (const g of grants.filter((a) => a.applicant === me)) {
    const program = programs.find((p) => p.slug === g.program)?.title ?? "a grant";
    const words = { received: "was received", shortlisted: "made the shortlist", approved: "was approved", declined: "wasn't selected this round" }[g.status];
    push({ id: `grant:${g.id}:${g.status}`, kind: "grant", title: `Your grant application ${words}`, sub: `${g.project} · ${program}`, href: "/grants", at: g.at });
  }

  for (const t of Object.values(forum).filter((x) => !x.hidden)) {
    for (const r of t.replies) {
      if (t.author === me && r.author !== me) push({ id: `forum:${t.id}:${r.id}`, kind: "answer", title: "New reply on your forum post", sub: t.title, href: `/forum/${t.id}`, at: r.at });
    }
    const solved = t.replies.find((r) => r.id === t.solved);
    if (solved && solved.author === me && t.author !== me) push({ id: `solved:${t.id}:${solved.id}`, kind: "answer", title: "Your reply solved someone's question", sub: t.title, href: `/forum/${t.id}`, at: solved.at });
  }

  const myProjects = new Set(Object.values(square.projects).filter((p) => p.owner === me).map((p) => p.id));
  for (const c of Object.values(square.claims)) {
    if (myProjects.has(c.project) && c.status === "pending" && c.hold) {
      push({ id: `square:${c.id}`, kind: "square", title: c.hold === "reciprocal" ? "Check a backer: you two back each other" : "A supporter is waiting for your check", sub: square.projects[c.project]?.name ?? "", href: "/forum", at: c.at });
    }
  }

  return notes.sort((a, b) => b.at - a.at).slice(0, 60);
}
