"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";
import { relative, short } from "@/lib/format";
import { FORUM_TAGS, tagLabel, type ForumTagId } from "@/lib/forum";

type Faces = Record<string, { name?: string; avatar?: string }>;
type Summary = { id: string; author: string; title: string; body: string; tag: ForumTagId; link?: string; at: number; solved?: string; replies: number; helpful: number; last: number; verified: boolean };
type Reply = { id: string; author: string; body: string; link?: string; at: number; helpful: string[] };
type Thread = { id: string; author: string; title: string; body: string; tag: ForumTagId; link?: string; at: number; solved?: string; replies: Reply[]; helpful: string[]; verified: Record<string, boolean> };

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
const Ext = ({ href }: { href: string }) => <a className="forum-link" href={href} target="_blank" rel="noreferrer nofollow ugc">{host(href)}<span aria-hidden> ↗</span></a>;

function Who({ address, faces, verified }: { address: string; faces: Faces; verified?: boolean }) {
  return (
    <Link href={`/u/${address}`} className="forum-who">
      <Identicon address={address} size={26} src={faces[address]?.avatar} />
      <span className={faces[address]?.name ? undefined : "mono"}>{faces[address]?.name ?? short(address)}</span>
      {verified && <span className="verified" title="Verified builder: proved a GitHub account">✓</span>}
    </Link>
  );
}

/** The list of posts, a tag filter, and the form to ask for help. */
/** With `embedded`, it renders as a section inside the Forum page instead of a page of its own. */
export function ForumBoard({ initial, faces, embedded = false }: { initial: Summary[]; faces: Faces; embedded?: boolean }) {
  const w = useWallet();
  const [threads, setThreads] = useState(initial);
  const [tag, setTag] = useState<ForumTagId | "all" | "open">("all");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: "", body: "", tag: "feedback" as ForumTagId, link: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useMemo(() => threads.filter((t) => tag === "all" || (tag === "open" ? !t.solved : t.tag === tag)), [threads, tag]);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (!w.address) return w.openSignIn();
    setBusy(true); setError(null);
    try {
      const r = await w.signedPost<{ result: { id: string } }>("/api/forum", { op: "thread", thread: f });
      location.href = `/forum/${r.result.id}`;
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setBusy(false); }
    finally { api<{ threads: Summary[] }>("/api/forum").then((r) => setThreads(r.threads)).catch(() => {}); }
  }

  return (
    <Wrap embedded={embedded}>
      <header className="forum-head">
        <div>
          {embedded ? <h2>Help desk</h2> : <h1>Ask the guild</h1>}
          <p className="muted">Share what you&apos;re building and ask for free help: feedback, a tester, a code or design review. Builders answer here, in the open.</p>
        </div>
        <button type="button" className="btn btn-gold" onClick={() => (w.address ? setOpen(!open) : w.openSignIn())} aria-expanded={open}>{open ? "Close" : "Ask for help"}</button>
      </header>

      {open && (
        <form className="forum-compose" onSubmit={post}>
          <label>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={100} required placeholder="Looking for 3 testers for a Soroban savings app" /></label>
          <fieldset className="forum-tags-pick">
            <legend>What help do you want?</legend>
            <div>{FORUM_TAGS.map((t) => <button type="button" key={t.id} aria-pressed={f.tag === t.id} onClick={() => setF({ ...f, tag: t.id })}>{t.label}</button>)}</div>
          </fieldset>
          <label>Details<textarea rows={6} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={3000} required placeholder="What it is, where you're stuck, and what a good answer looks like." /></label>
          <label>Project link <span className="muted">optional</span><input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://github.com/you/project" /></label>
          <div className="forum-compose-foot">
            <span className="muted small">Your wallet signs the post. No fee, no payment. Up to 3 posts a day.</span>
            <button className="btn btn-gold" disabled={busy}>{busy ? "Signing…" : "Sign and post"}</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      )}

      <div className="forum-filter" role="tablist" aria-label="Filter posts">
        {[{ id: "all", label: "All" }, { id: "open", label: "Unsolved" }, ...FORUM_TAGS].map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tag === t.id} onClick={() => setTag(t.id as typeof tag)}>{t.label}</button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="notes-empty"><img src="/mascot/still.png" alt="" width={44} height={62} /><p>No posts here yet. Ask the first question.</p></div>
      ) : (
        <ul className="forum-list">
          {list.map((t) => (
            <li key={t.id}>
              <Link href={`/forum/${t.id}`} className="forum-row">
                <span className={`forum-tag ft-${t.tag}`}>{tagLabel(t.tag)}</span>
                <span className="forum-row-main">
                  <b>{t.title}</b>
                  <span className="muted">{t.body}</span>
                  <span className="forum-meta">
                    <span>{faces[t.author]?.name ?? short(t.author)}{t.verified && " ✓"}</span>
                    <span>{relative(t.last)}</span>
                    {t.link && <span>{host(t.link)}</span>}
                  </span>
                </span>
                <span className="forum-row-side">
                  {t.solved ? <span className="forum-solved">Solved</span> : null}
                  <span className="forum-count" title="Replies">{t.replies}<small>{t.replies === 1 ? "reply" : "replies"}</small></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && list.length < 4 && <div className="ghost-rows big" aria-hidden>{Array.from({ length: 4 - list.length }, (_, i) => <div key={i} className="ghost-row"><span className="ghost ghost-dot" /><span className="ghost-col"><span className="ghost ghost-line w60" /><span className="ghost ghost-line w90" /></span></div>)}</div>}
    </Wrap>
  );
}

function Wrap({ embedded, children }: { embedded: boolean; children: React.ReactNode }) {
  return embedded ? <section className="forum forum-embedded">{children}</section> : <main className="page forum">{children}</main>;
}

/** One post with its replies, "this helped" marks, and the author's "solved" pick. */
export function ForumThreadView({ initial, faces }: { initial: Thread; faces: Faces }) {
  const w = useWallet();
  const [t, setT] = useState(initial);
  const [reply, setReply] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = w.address === t.author;
  const refresh = () => api<Thread>(`/api/forum?id=${t.id}`).then(setT).catch(() => {});

  async function act(key: string, body: Record<string, unknown>, after?: () => void) {
    if (!w.address) return w.openSignIn();
    setBusy(key); setError(null);
    try { await w.signedPost("/api/forum", body); after?.(); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  const replies = [...t.replies].sort((a, b) => (a.id === t.solved ? -1 : b.id === t.solved ? 1 : a.at - b.at));
  return (
    <main className="page forum forum-thread">
      <Link href="/forum" className="back">← All posts</Link>
      <article className="forum-post">
        <div className="forum-post-top"><span className={`forum-tag ft-${t.tag}`}>{tagLabel(t.tag)}</span>{t.solved && <span className="forum-solved">Solved</span>}</div>
        <h1>{t.title}</h1>
        <div className="forum-meta"><Who address={t.author} faces={faces} verified={t.verified[t.author]} /><span>{relative(t.at)}</span></div>
        <p className="forum-body">{t.body}</p>
        {t.link && <Ext href={t.link} />}
        <div className="forum-actions">
          <button type="button" className="helpful" aria-pressed={Boolean(w.address && t.helpful.includes(w.address))} disabled={mine || busy !== null}
            onClick={() => act("p", { op: "helpful", thread: t.id })}>👍 Helpful <b>{t.helpful.length}</b></button>
        </div>
      </article>

      <h2 className="forum-replies-head">{t.replies.length} {t.replies.length === 1 ? "reply" : "replies"}</h2>
      <ol className="forum-replies">
        {replies.map((r) => (
          <li key={r.id} className={r.id === t.solved ? "is-solution" : undefined}>
            {r.id === t.solved && <span className="forum-solved">Solved it</span>}
            <div className="forum-meta"><Who address={r.author} faces={faces} verified={t.verified[r.author]} /><span>{relative(r.at)}</span></div>
            <p className="forum-body">{r.body}</p>
            {r.link && <Ext href={r.link} />}
            <div className="forum-actions">
              <button type="button" className="helpful" aria-pressed={Boolean(w.address && r.helpful.includes(w.address))} disabled={w.address === r.author || busy !== null}
                onClick={() => act(r.id, { op: "helpful", thread: t.id, reply: r.id })}>👍 Helpful <b>{r.helpful.length}</b></button>
              {mine && (
                <button type="button" className="btn btn-line btn-sm" disabled={busy !== null}
                  onClick={() => act(`s${r.id}`, { op: "solve", thread: t.id, reply: t.solved === r.id ? "" : r.id })}>
                  {t.solved === r.id ? "Unmark" : "Mark as solved"}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>

      <form className="forum-compose" onSubmit={(e) => { e.preventDefault(); void act("reply", { op: "reply", reply: { thread: t.id, body: reply, link } }, () => { setReply(""); setLink(""); }); }}>
        <label>Your reply<textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} required placeholder="Be specific: what you tried, what you'd change, what you found." /></label>
        <label>Link <span className="muted">optional, e.g. a PR or a screenshot</span><input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>
        <div className="forum-compose-foot">
          <span className="muted small">Signed by your wallet. Links show their full domain.</span>
          <button className="btn btn-gold" disabled={busy !== null}>{busy === "reply" ? "Signing…" : w.address ? "Sign and reply" : "Sign in to reply"}</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </main>
  );
}
