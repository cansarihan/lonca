/**
 * The forum: builders share a project and ask for free help (feedback, testing, a code or design
 * review). Posts are signed by the wallet like the Square's; no money moves. Limits keep it
 * readable: a few threads a day per account, links shown in full, and only the author marks a
 * reply as the one that solved it.
 */
import { randomUUID } from "node:crypto";
import { store, type ForumTag, type ForumThread } from "./store";
import { cleanLink, SquareError } from "./square";
import { FORUM_TAGS } from "../forum";

export const FORUM_PURPOSE = "lonca:forum";
export const TAGS: Record<ForumTag, string> = Object.fromEntries(FORUM_TAGS.map((t) => [t.id, t.label])) as Record<ForumTag, string>;
const THREADS_PER_DAY = 3;
const REPLIES_PER_DAY = 30;
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);
const text = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
const optLink = (v: unknown) => (String(v ?? "").trim() ? cleanLink(v) : undefined);

export type ThreadInput = { title?: string; body?: string; tag?: string; link?: string };
export function cleanThread(t: ThreadInput) {
  const title = text(t.title, 100).replace(/\s+/g, " ");
  const body = text(t.body, 3000);
  if (title.length < 8) throw new SquareError("Give the post a title of at least 8 characters.");
  if (body.length < 30) throw new SquareError("Say a bit more: what is it, and what help do you want? At least 30 characters.");
  if (!(t.tag && t.tag in TAGS)) throw new SquareError("Pick what kind of help you want.");
  return { title, body, tag: t.tag as ForumTag, link: optLink(t.link) };
}

export type ReplyInput = { thread?: string; body?: string; link?: string };
export function cleanReply(r: ReplyInput) {
  const body = text(r.body, 2000);
  if (body.length < 5) throw new SquareError("Write a reply first.");
  return { thread: String(r.thread ?? ""), body, link: optLink(r.link) };
}

export async function postThread(author: string, t: ReturnType<typeof cleanThread>) {
  const thread: ForumThread = { id: randomUUID().slice(0, 8), author, ...t, at: now(), replies: [], helpful: [] };
  return store.updateForum((all) => {
    const today = Object.values(all).filter((x) => x.author === author && x.at > now() - DAY).length;
    if (today >= THREADS_PER_DAY) throw new SquareError(`You can start ${THREADS_PER_DAY} posts a day. Reply to others in the meantime.`);
    all[thread.id] = thread;
    return { id: thread.id };
  });
}

export async function replyTo(author: string, r: ReturnType<typeof cleanReply>) {
  return store.updateForum((all) => {
    const t = all[r.thread];
    if (!t || t.hidden) throw new SquareError("That post is gone.");
    const today = Object.values(all).flatMap((x) => x.replies).filter((x) => x.author === author && x.at > now() - DAY).length;
    if (today >= REPLIES_PER_DAY) throw new SquareError("That's a lot of replies for one day. Try again tomorrow.");
    const reply = { id: randomUUID().slice(0, 8), author, body: r.body, link: r.link, at: now(), helpful: [] };
    t.replies.push(reply);
    return { id: reply.id };
  });
}

/** The author picks the reply that solved it, or clears it with an empty id. */
export async function markSolved(author: string, threadId: string, replyId: string) {
  return store.updateForum((all) => {
    const t = all[threadId];
    if (!t || t.hidden) throw new SquareError("That post is gone.");
    if (t.author !== author) throw new SquareError("Only the person who asked can mark it solved.");
    if (replyId && !t.replies.some((r) => r.id === replyId)) throw new SquareError("That reply isn't on this post.");
    t.solved = replyId || undefined;
    return { solved: t.solved ?? null };
  });
}

/** A "this helped" toggle on a post or reply; not on your own. */
export async function toggleHelpful(who: string, threadId: string, replyId?: string) {
  return store.updateForum((all) => {
    const t = all[threadId];
    if (!t || t.hidden) throw new SquareError("That post is gone.");
    const target = replyId ? t.replies.find((r) => r.id === replyId) : t;
    if (!target) throw new SquareError("That reply is gone.");
    if (target.author === who) throw new SquareError("You can't mark your own post as helpful.");
    target.helpful = target.helpful.includes(who) ? target.helpful.filter((a) => a !== who) : [...target.helpful, who];
    return { helpful: target.helpful.length };
  });
}

export type ThreadSummary = Omit<ForumThread, "replies" | "helpful"> & { replies: number; helpful: number; last: number; verified: boolean };

export async function forumList(): Promise<ThreadSummary[]> {
  const all = Object.values(await store.forum()).filter((t) => !t.hidden);
  const out = await Promise.all(all.map(async (t) => ({
    id: t.id, author: t.author, title: t.title, body: t.body.slice(0, 220), tag: t.tag, link: t.sample ? undefined : t.link, at: t.at, solved: t.solved, sample: t.sample,
    replies: t.replies.length, helpful: t.helpful.length, last: Math.max(t.at, ...t.replies.map((r) => r.at)),
    verified: Boolean(await store.github(t.author)),
  })));
  return out.sort((a, b) => b.last - a.last);
}

export async function forumThread(id: string) {
  const t = (await store.forum())[id];
  if (!t || t.hidden) return null;
  const people = [...new Set([t.author, ...t.replies.map((r) => r.author)])];
  const verified = Object.fromEntries(await Promise.all(people.map(async (a) => [a, Boolean(await store.github(a))] as const)));
  // Sample threads link to made-up addresses; those links are dropped.
  const links = t.sample ? { link: undefined, replies: t.replies.map((r) => ({ ...r, link: undefined })) } : {};
  return { ...t, ...links, verified };
}
