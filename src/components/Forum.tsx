"use client";
import Link from "next/link";
import { GhostRows } from "./Ghost";
import { useMemo, useState } from "react";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";
import { short } from "@/lib/format";
import { FORUM_TAGS, tagLabel, type ForumTagId } from "@/lib/forum";
import { useT } from "./LangProvider";

type Faces = Record<string, { name?: string; avatar?: string }>;
type Summary = { id: string; author: string; title: string; body: string; tag: ForumTagId; link?: string; at: number; solved?: string; replies: number; helpful: number; last: number; verified: boolean; sample?: boolean };
type Reply = { id: string; author: string; body: string; link?: string; at: number; helpful: string[] };
type Thread = { id: string; author: string; title: string; body: string; tag: ForumTagId; link?: string; at: number; solved?: string; replies: Reply[]; helpful: string[]; verified: Record<string, boolean>; sample?: boolean };

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
/** The server sends at most 220 characters of a post; if that cut a word in half, end at the last whole word. CSS clamps what shows. */
const PREVIEW = 220;
const preview = (body: string) => {
  if (body.length < PREVIEW) return body;
  const cut = body.replace(/\s+\S*$/, "");
  return `${cut && cut !== body ? cut : body}…`;
};
const Ext = ({ href }: { href: string }) => <a className="forum-link" href={href} target="_blank" rel="noreferrer nofollow ugc">{host(href)}<span aria-hidden> ↗</span></a>;

function Who({ address, faces, verified }: { address: string; faces: Faces; verified?: boolean }) {
  const { t } = useT();
  return (
    <Link href={`/u/${address}`} className="forum-who">
      <Identicon address={address} size={26} src={faces[address]?.avatar} />
      <span className={faces[address]?.name ? undefined : "mono"}>{faces[address]?.name ?? short(address)}</span>
      {verified && <span className="verified" title={t("Verified builder: proved a GitHub account")}>✓</span>}
    </Link>
  );
}

/** The list of posts, a tag filter, and the form to ask for help. */
/** With `embedded`, it renders as a section inside the Forum page instead of a page of its own. */
export function ForumBoard({ initial, faces, embedded = false }: { initial: Summary[]; faces: Faces; embedded?: boolean }) {
  const w = useWallet();
  const { t, f: fmt } = useT();
  const [threads, setThreads] = useState(initial);
  const [tag, setTag] = useState<ForumTagId | "all" | "open">("all");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", tag: "feedback" as ForumTagId, link: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useMemo(() => threads.filter((x) => tag === "all" || (tag === "open" ? !x.solved : x.tag === tag)), [threads, tag]);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    if (!w.address) return w.openSignIn();
    setBusy(true); setError(null);
    try {
      const r = await w.signedPost<{ result: { id: string } }>("/api/forum", { op: "thread", thread: form });
      location.href = `/forum/${r.result.id}`;
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); setBusy(false); }
    finally { api<{ threads: Summary[] }>("/api/forum").then((r) => setThreads(r.threads)).catch(() => {}); }
  }

  return (
    <Wrap embedded={embedded}>
      <header className="forum-head">
        <div>
          {embedded ? <h2>{t("Help desk")}</h2> : <h1>{t("Ask the guild")}</h1>}
          <p className="muted">{t("Share what you're building and ask for free help: feedback, a tester, a code or design review. Builders answer here, in the open.")}</p>
        </div>
        <button type="button" className="btn btn-gold" onClick={() => (w.address ? setOpen(!open) : w.openSignIn())} aria-expanded={open}>{open ? t("Close") : t("Ask for help")}</button>
      </header>

      {open && (
        <form className="forum-compose" onSubmit={post}>
          <label>{t("Title")}<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={100} required placeholder={t("Looking for 3 testers for a Soroban savings app")} /></label>
          <fieldset className="forum-tags-pick">
            <legend>{t("What help do you want?")}</legend>
            <div>{FORUM_TAGS.map((x) => <button type="button" key={x.id} aria-pressed={form.tag === x.id} onClick={() => setForm({ ...form, tag: x.id })}>{t(x.label)}</button>)}</div>
          </fieldset>
          <label>{t("Details")}<textarea rows={6} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={3000} required placeholder={t("What it is, where you're stuck, and what a good answer looks like.")} /></label>
          <label>{t("Project link")} <span className="muted">{t("optional")}</span><input value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://github.com/you/project" /></label>
          <div className="forum-compose-foot">
            <span className="muted small">{t("Your wallet signs the post. No fee, no payment. Up to 3 posts a day.")}</span>
            <button className="btn btn-gold" disabled={busy}>{busy ? t("Signing…") : t("Sign and post")}</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      )}

      <div className="forum-filter" role="tablist" aria-label={t("Filter posts")}>
        {[{ id: "all", label: t("All") }, { id: "open", label: t("Unsolved") }, ...FORUM_TAGS.map((x) => ({ id: x.id, label: t(x.label) }))].map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tag === x.id} onClick={() => setTag(x.id as typeof tag)}>{x.label}</button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="notes-empty"><img src="/mascot/still.png" alt="" width={44} height={62} /><p>{t("No posts here yet. Ask the first question.")}</p></div>
      ) : (
        <ul className="forum-list">
          {list.map((x) => (
            <li key={x.id}>
              <Link href={`/forum/${x.id}`} className="forum-row">
                <span className={`forum-tag ft-${x.tag}`}>{t(tagLabel(x.tag))}</span>
                <span className="forum-row-main">
                  <b>{x.title}</b>{x.sample && <span className="sample-tag" title={t("A made-up post that shows how the help desk works.")}>{t("Example")}</span>}
                  <span className="muted forum-preview">{preview(x.body)}</span>
                  <span className="forum-meta">
                    <span>{faces[x.author]?.name ?? short(x.author)}{x.verified && " ✓"}</span>
                    <span>{fmt.relative(x.last)}</span>
                    {x.link && <span>{host(x.link)}</span>}
                  </span>
                </span>
                <span className="forum-row-side">
                  {x.solved ? <span className="forum-solved">{t("Solved")}</span> : null}
                  <span className="forum-count" title={t("Replies")}>{x.replies}<small>{x.replies === 1 ? t("reply") : t("replies")}</small></span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && list.length < 4 && <GhostRows n={4 - list.length} big note={t("Room for more questions.")} action={{ label: t("Ask for help"), onClick: () => (w.address ? setOpen(true) : w.openSignIn()) }} />}
    </Wrap>
  );
}

function Wrap({ embedded, children }: { embedded: boolean; children: React.ReactNode }) {
  return embedded ? <section className="forum forum-embedded">{children}</section> : <main className="page forum">{children}</main>;
}

/** One post with its replies, "this helped" marks, and the author's "solved" pick. */
export function ForumThreadView({ initial, faces }: { initial: Thread; faces: Faces }) {
  const w = useWallet();
  const [th, setTh] = useState(initial);
  const { t, f: fmt } = useT();
  const [reply, setReply] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mine = w.address === th.author;
  const refresh = () => api<Thread>(`/api/forum?id=${th.id}`).then(setTh).catch(() => {});

  async function act(key: string, body: Record<string, unknown>, after?: () => void) {
    if (!w.address) return w.openSignIn();
    setBusy(key); setError(null);
    try { await w.signedPost("/api/forum", body); after?.(); await refresh(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(null); }
  }

  const replies = [...th.replies].sort((a, b) => (a.id === th.solved ? -1 : b.id === th.solved ? 1 : a.at - b.at));
  return (
    <main className="page forum forum-thread">
      <Link href="/forum" className="back">← {t("All posts")}</Link>
      <article className="forum-post">
        <div className="forum-post-top"><span className={`forum-tag ft-${th.tag}`}>{t(tagLabel(th.tag))}</span>{th.solved && <span className="forum-solved">{t("Solved")}</span>}</div>
        <h1>{th.title}</h1>
        {th.sample && <span className="sample-tag" title={t("A made-up post that shows how the help desk works.")}>{t("Example")}</span>}
        <div className="forum-meta"><Who address={th.author} faces={faces} verified={th.verified[th.author]} /><span>{fmt.relative(th.at)}</span></div>
        <p className="forum-body">{th.body}</p>
        {th.link && <Ext href={th.link} />}
        <div className="forum-actions">
          <button type="button" className="helpful" aria-pressed={Boolean(w.address && th.helpful.includes(w.address))} disabled={mine || busy !== null}
            onClick={() => act("p", { op: "helpful", thread: th.id })}>👍 {t("Helpful")} <b>{th.helpful.length}</b></button>
        </div>
      </article>

      <h2 className="forum-replies-head">{th.replies.length} {th.replies.length === 1 ? t("reply") : t("replies")}</h2>
      <ol className="forum-replies">
        {replies.map((r) => (
          <li key={r.id} className={r.id === th.solved ? "is-solution" : undefined}>
            {r.id === th.solved && <span className="forum-solved">{t("Solved it")}</span>}
            <div className="forum-meta"><Who address={r.author} faces={faces} verified={th.verified[r.author]} /><span>{fmt.relative(r.at)}</span></div>
            <p className="forum-body">{r.body}</p>
            {r.link && <Ext href={r.link} />}
            <div className="forum-actions">
              <button type="button" className="helpful" aria-pressed={Boolean(w.address && r.helpful.includes(w.address))} disabled={w.address === r.author || busy !== null}
                onClick={() => act(r.id, { op: "helpful", thread: th.id, reply: r.id })}>👍 {t("Helpful")} <b>{r.helpful.length}</b></button>
              {mine && (
                <button type="button" className="btn btn-line btn-sm" disabled={busy !== null}
                  onClick={() => act(`s${r.id}`, { op: "solve", thread: th.id, reply: th.solved === r.id ? "" : r.id })}>
                  {th.solved === r.id ? t("Unmark") : t("Mark as solved")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ol>

      <form className="forum-compose" onSubmit={(e) => { e.preventDefault(); void act("reply", { op: "reply", reply: { thread: th.id, body: reply, link } }, () => { setReply(""); setLink(""); }); }}>
        <label>{t("Your reply")}<textarea rows={4} value={reply} onChange={(e) => setReply(e.target.value)} maxLength={2000} required placeholder={t("Be specific: what you tried, what you'd change, what you found.")} /></label>
        <label>{t("Link")} <span className="muted">{t("optional, e.g. a PR or a screenshot")}</span><input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" /></label>
        <div className="forum-compose-foot">
          <span className="muted small">{t("Signed by your wallet. Links show their full domain.")}</span>
          <button className="btn btn-gold" disabled={busy !== null}>{busy === "reply" ? t("Signing…") : w.address ? t("Sign and reply") : t("Sign in to reply")}</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </main>
  );
}
