"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";
import { Bazaar, socialOf } from "./Bazaar";
import { ForumBoard } from "./Forum";

type TaskKind = "follow" | "join" | "try" | "feedback";
type Mine = "open" | "checking" | "done" | "rejected";
type Task = { id: string; kind: TaskKind; label: string; url?: string; points: number; done: number; mine: Mine };
type Claim = { id: string; supporter: string; at: number; note?: string; hold?: "reciprocal" | "owner"; autoAt?: number; taskLabel: string; points: number };
type Project = { id: string; owner: string; name: string; blurb: string; kind: number; links: string[]; tasks: Task[]; createdAt: number; featuredUntil?: number; boostedUntil?: number; backers: string[]; review: Claim[] };
type Me = { earned: number; waiting: number; today: number; spent: number; available: number; verified: boolean; given: number; received: number; cap: number };
type View = { projects: Project[]; me: Me | null; recent: { supporter: string; project: string; name: string; points: number; at: number }[]; rules: { cap: number; featureCost: number; featureHours: number; boostCost: number; boostHours: number; stalls: number; points: Record<TaskKind, number> } };
type Faces = Record<string, { name?: string; avatar?: string }>;

const BRANCH = ["Content", "Design", "Code", "Bug bounty"];
const SLUG = ["content", "design", "code", "bug"];
const KIND_HINT: Record<TaskKind, string> = { follow: "Follow an account", join: "Join a community", try: "Try the app on testnet", feedback: "Write honest feedback" };
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const ago = (t: number) => { const s = Date.now() / 1000 - t; return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86_400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86_400)}d ago`; };
const left = (t: number) => {
  const s = t - Date.now() / 1000;
  if (s <= 0) return "ending";
  if (s < 3600) return `${Math.ceil(s / 60)}m left`;
  if (s < 2 * 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m left`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h left`;
};

/** A star, not a seal: points are reputation, kept visually apart from prizes. */
function Spark({ size = 16 }: { size?: number }) {
  return <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" /></svg>;
}

type Threads = Parameters<typeof ForumBoard>[0]["initial"];

/** The Forum: the bazaar of rented stalls on top, then projects to back and the help desk. */
export function SquareBoard({ initial, faces, threads }: { initial: View; faces: Faces; threads: Threads }) {
  const w = useWallet();
  const [view, setView] = useState<View>(initial);
  const [branch, setBranch] = useState(-1);
  const [sort, setSort] = useState<"top" | "new" | "backed" | "fewest">("top");
  const [tab, setTab] = useState<"projects" | "help">("projects");
  const [open, setOpen] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const reload = useCallback(async () => {
    setView(await api<View>(`/api/square${w.address ? `?address=${w.address}` : ""}`));
  }, [w.address]);
  useEffect(() => { reload().catch(() => {}); }, [reload]);

  async function act(key: string, body: Record<string, unknown>, done: string) {
    if (!w.address) return w.openSignIn();
    setBusy(key); setMsg(null);
    try {
      await w.signedPost("/api/square", body);
      await reload();
      setMsg({ tone: "ok", text: done });
      return true;
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
      return false;
    } finally { setBusy(null); }
  }

  const now = Date.now() / 1000;
  const showcase = view.projects.filter((p) => (p.featuredUntil ?? 0) > now).sort((a, b) => (b.featuredUntil ?? 0) - (a.featuredUntil ?? 0));
  const list = useMemo(() => {
    const l = view.projects.filter((p) => branch < 0 || p.kind === branch);
    const boost = (p: Project) => ((p.boostedUntil ?? 0) > Date.now() / 1000 ? p.boostedUntil! : 0);
    const by = { top: (a: Project, b: Project) => boost(b) - boost(a) || b.backers.length - a.backers.length || b.createdAt - a.createdAt, new: (a: Project, b: Project) => b.createdAt - a.createdAt, backed: (a: Project, b: Project) => b.backers.length - a.backers.length, fewest: (a: Project, b: Project) => a.backers.length - b.backers.length };
    return l.sort(by[sort]);
  }, [view.projects, branch, sort]);
  const mine = view.projects.filter((p) => p.owner === w.address);
  const me = view.me;
  const nameOf = (a: string) => faces[a]?.name ?? short(a);
  const openProject = (id: string) => { setTab("projects"); setOpen(id); setTimeout(() => document.getElementById(`p-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); };
  const rent = () => {
    if (!w.address) return w.openSignIn();
    if (mine.length) return document.getElementById("sq-mine")?.scrollIntoView({ behavior: "smooth", block: "center" });
    setSharing(true);
    setTimeout(() => document.querySelector(".sq-share")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  return (
    <>
    <Bazaar stalls={showcase.slice(0, view.rules.stalls)} count={view.rules.stalls} cost={view.rules.featureCost} faces={faces} onOpen={openProject} onRent={rent} />
    <div className="guild">
      <aside className="tile guild-side" aria-label="Your points and recent supporters">
        <div className="tile-head"><h2>Your points</h2><button type="button" className="pill-link" onClick={() => (w.address ? setSharing(true) : w.openSignIn())}>Share a project</button></div>
        <div className="points-card">
          <span className="points-label"><Spark /> Guild points <span className="points-note">reputation, not money</span></span>
          <b className="points-big">{me?.available ?? 0}</b>
          <span>{me ? `${me.waiting} waiting · ${me.spent} spent on stalls and boosts` : "Sign in to collect points"}</span>
          <div className="points-cap" aria-label={`Today ${me?.today ?? 0} of ${view.rules.cap} points`}>
            <span className="points-cap-label"><span>Today</span><span>{me?.today ?? 0} / {view.rules.cap}</span></span>
            <span className="points-bar"><span style={{ width: `${Math.min(100, ((me?.today ?? 0) / view.rules.cap) * 100)}%` }} /></span>
          </div>
          {w.address && me && !me.verified && (
            <Link href="/me/profile" className="points-lock">🔒 Verify your GitHub to earn points. Unverified accounts can browse but not collect.</Link>
          )}
          {me?.verified && <span className="points-ok">Verified builder: your support counts</span>}
        </div>
        {me && <p className="mutual">You backed <b>{me.given}</b> {me.given === 1 ? "project" : "projects"}; yours got <b>{me.received}</b> {me.received === 1 ? "backer" : "backers"}.</p>}

        <section aria-labelledby="sq-recent">
            <div className="tile-head"><h2 id="sq-recent">Recent supporters</h2></div>
            {view.recent.length === 0 && <GhostRows n={3} note="Supporters show up here as people back projects." />}
            <ul className="earned">
              {view.recent.map((r) => (
                <li key={r.supporter + r.project + r.at}>
                  <Identicon address={r.supporter} size={40} src={faces[r.supporter]?.avatar} />
                  <a href={`/u/${r.supporter}`} className="earned-who"><b>{nameOf(r.supporter)}</b><span>backed {r.name}</span></a>
                  <span className="earned-amt pts"><b>+{r.points}</b><small>{ago(r.at)}</small></span>
                </li>
              ))}
            </ul>
          </section>

        <section className="sq-rules">
          <h2>How points stay honest</h2>
          <ul>
            <li>Only verified builders earn points.</li>
            <li>Follow and join tasks wait 24 hours; the owner can reject them.</li>
            <li>Two accounts that keep backing each other go to the owner for a check.</li>
            <li>At most {view.rules.cap} points a day per person.</li>
            <li>A day in a bazaar stall costs {view.rules.featureCost} points; a {view.rules.boostHours}-hour boost up the list costs {view.rules.boostCost}.</li>
          </ul>
        </section>
      </aside>

      <main className="guild-main">
        {msg && <p className={`sq-msg sq-${msg.tone}`} role="status">{msg.text}</p>}

        {sharing && w.address && (
          <ShareForm busy={busy === "share"} onCancel={() => setSharing(false)} onSave={async (project) => { if (await act("share", { op: "project", project }, "Your project is on the Square.")) setSharing(false); }} />
        )}

        {mine.length > 0 && (
          <section className="tile" aria-labelledby="sq-mine">
            <div className="tile-head"><h2 id="sq-mine">Your projects</h2><span className="muted">{me?.available ?? 0} points to spend</span></div>
            <div className="sq-mine">
              {mine.map((p) => (
                <div key={p.id} className="sq-mine-row">
                  <span className={`sq-mono dal-${SLUG[p.kind]}`}>{p.name.slice(0, 1).toUpperCase()}</span>
                  <span className="sq-mine-body"><b>{p.name}</b><span className="muted">{p.backers.length} backers · {p.review.length} to review{(p.featuredUntil ?? 0) > now ? ` · in the bazaar, ${left(p.featuredUntil!)}` : ""}{(p.boostedUntil ?? 0) > now ? ` · boosted, ${left(p.boostedUntil!)}` : ""}</span></span>
                  <span className="sq-mine-actions">
                    <button type="button" className="btn btn-line btn-sm" disabled={busy === `b${p.id}` || (me?.available ?? 0) < view.rules.boostCost}
                      onClick={() => act(`b${p.id}`, { op: "boost", project: p.id }, `${p.name} moves up the list for ${view.rules.boostHours} hours.`)}
                      title={(me?.available ?? 0) < view.rules.boostCost ? `Needs ${view.rules.boostCost} points` : undefined}>
                      <Spark size={13} /> Boost · {view.rules.boostCost}
                    </button>
                    <button type="button" className="btn btn-line btn-sm" disabled={busy === `f${p.id}` || (me?.available ?? 0) < view.rules.featureCost}
                      onClick={() => act(`f${p.id}`, { op: "feature", project: p.id }, `${p.name} has a bazaar stall for ${view.rules.featureHours} hours.`)}
                      title={(me?.available ?? 0) < view.rules.featureCost ? `Needs ${view.rules.featureCost} points` : undefined}>
                      <Spark size={13} /> Stall · {view.rules.featureCost}
                    </button>
                  </span>
                </div>
              ))}
            </div>
            {mine.some((p) => p.review.length) && (
              <div className="sq-review">
                <h3>Waiting for your check</h3>
                {mine.flatMap((p) => p.review.map((c) => ({ ...c, pname: p.name }))).map((c) => (
                  <div key={c.id} className="sq-review-row">
                    <Identicon address={c.supporter} size={32} src={faces[c.supporter]?.avatar} />
                    <div>
                      <b>{nameOf(c.supporter)}</b> <span className="muted">· {c.taskLabel} on {c.pname} · +{c.points}</span>
                      {c.hold === "reciprocal" && <span className="sq-flag">You two back each other: check it is real</span>}
                      {c.autoAt && <span className="sq-flag soft">Counts {left(c.autoAt).replace("left", "from now")} unless you reject it</span>}
                      {c.note && <p className="sq-note">{c.note}</p>}
                    </div>
                    <div className="sq-review-actions">
                      <button type="button" className="btn btn-gold btn-sm" disabled={!!busy} onClick={() => act(`r${c.id}`, { op: "review", claim: c.id, approve: true }, "Approved.")}>Approve</button>
                      <button type="button" className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(`r${c.id}`, { op: "review", claim: c.id, approve: false }, "Rejected; no points given.")}>Reject</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="forum-tabs" role="tablist" aria-label="Forum sections" id="projects">
          <button type="button" role="tab" aria-selected={tab === "projects"} onClick={() => setTab("projects")}>Projects <span className="dtabs-count">{view.projects.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === "help"} onClick={() => setTab("help")}>Help desk <span className="dtabs-count">{threads.length}</span></button>
          <button type="button" className="btn btn-gold btn-sm forum-tabs-cta" onClick={() => (w.address ? setSharing(true) : w.openSignIn())}>Share your project</button>
        </div>

        {tab === "help" ? <ForumBoard initial={threads} faces={faces} embedded /> : (
        <section className="tile" aria-labelledby="sq-feed">
          <div className="tile-head">
            <h2 id="sq-feed">{branch < 0 ? "Projects" : `${BRANCH[branch]} projects`}</h2>
            <div className="order-tools">
              <div className="seg-small" role="group" aria-label="Branch">
                <button type="button" aria-pressed={branch < 0} onClick={() => setBranch(-1)}>All</button>
                {BRANCH.map((b, i) => <button key={b} type="button" aria-pressed={branch === i} onClick={() => setBranch(i)}>{b}</button>)}
              </div>
              <label className="sr" htmlFor="sq-sort">Sort</label>
              <select id="sq-sort" className="sq-select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="top">Top</option><option value="new">Newest</option><option value="backed">Most backed</option><option value="fewest">Needs backers</option>
              </select>
            </div>
          </div>
          {list.length > 0 && (
            <ul className="sq-list">
              {list.map((p) => (
                <ProjectCard key={p.id} p={p} faces={faces} me={me} self={p.owner === w.address} expanded={open === p.id}
                  toggle={() => setOpen(open === p.id ? null : p.id)} busy={busy}
                  claim={(task, note) => act(`c${task}`, { op: "claim", claim: { project: p.id, task, note } }, "Recorded. Points show once the task is checked.")} />
              ))}
            </ul>
          )}
          {list.length < 4 && <GhostRows n={4 - list.length} big note={list.length ? "Room for more projects. Share yours and it lands here." : "No projects here yet. Share yours and it lands here."} />}
        </section>
        )}
      </main>
    </div>
    </>
  );
}

/** Placeholder rows for empty space: clearly empty, shaped like what will fill it. */
export function GhostRows({ n, note, big = false }: { n: number; note?: string; big?: boolean }) {
  return (
    <div className={`ghost-rows${big ? " big" : ""}`}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="ghost-row" aria-hidden>
          <span className="ghost ghost-dot" />
          <span className="ghost-col"><span className="ghost ghost-line w60" /><span className="ghost ghost-line w90" /></span>
        </div>
      ))}
      {note && <p className="ghost-note">{note}</p>}
    </div>
  );
}

function ProjectCard({ p, faces, me, self, expanded, toggle, busy, claim }: { p: Project; faces: Faces; me: Me | null; self: boolean; expanded: boolean; toggle: () => void; busy: string | null; claim: (task: string, note: string) => Promise<unknown> }) {
  const doneCount = p.tasks.filter((t) => t.mine === "done").length;
  const pts = p.tasks.filter((t) => t.mine === "open").reduce((a, t) => a + t.points, 0);
  return (
    <li id={`p-${p.id}`} className={`sq-card${expanded ? " is-open" : ""}${(p.boostedUntil ?? 0) > Date.now() / 1000 ? " is-boosted" : ""}`}>
      <button type="button" className="sq-card-head" onClick={toggle} aria-expanded={expanded}>
        <span className={`sq-mono dal-${SLUG[p.kind]}`}>{p.name.slice(0, 1).toUpperCase()}</span>
        <span className="sq-card-body">
          <span className="order-sponsor">{faces[p.owner]?.name ?? short(p.owner)}{(p.boostedUntil ?? 0) > Date.now() / 1000 && <span className="sq-boosted"><Spark size={11} /> Boosted</span>}</span>
          <span className="order-title">{p.name}</span>
          <span className="sq-blurb">{p.blurb}</span>
          <span className="order-tags">
            <span className={`dal-chip dal-${SLUG[p.kind]}`}>{BRANCH[p.kind]}</span>
            {p.links.length > 0 && <span className="sq-socials">{p.links.map((l) => socialOf(l).label).join(" · ")}</span>}
            <span className="muted">{p.tasks.length} tasks · {doneCount}/{p.tasks.length} done by you</span>
            <span className="sq-backers">{p.backers.slice(0, 4).map((a) => <Identicon key={a} address={a} size={22} src={faces[a]?.avatar} />)} <span className="muted">{p.backers.length} backers</span></span>
          </span>
        </span>
        <span className="sq-earn">{self ? <><b>Yours</b><small>manage above</small></> : <><b><Spark size={14} /> {pts}</b><small>points open</small></>}</span>
      </button>
      {expanded && (
        <div className="sq-detail">
          {p.links.length > 0 && (
            <div className="sq-links">{p.links.map((l) => { const so = socialOf(l); return <a key={l} href={l} target="_blank" rel="noreferrer noopener"><b>{so.label}</b> {so.host} <span aria-hidden>↗</span><span className="sr"> (opens {l})</span></a>; })}</div>
          )}
          <ul className="sq-tasks">
            {p.tasks.map((t) => <TaskRow key={t.id} t={t} self={self} me={me} busy={busy === `c${t.id}`} claim={(note) => claim(t.id, note)} />)}
          </ul>
        </div>
      )}
    </li>
  );
}

function TaskRow({ t, self, me, busy, claim }: { t: Task; self: boolean; me: Me | null; busy: boolean; claim: (note: string) => Promise<unknown> }) {
  const [note, setNote] = useState("");
  const needsNote = t.kind === "feedback" || t.kind === "try";
  const state = { open: "Open", checking: "Checking", done: "Done", rejected: "Rejected" }[t.mine];
  const locked = me && !me.verified;
  return (
    <li className={`sq-task sq-${t.mine}`}>
      <div className="sq-task-main">
        <span className={`sq-state st-${t.mine}`}>{state}</span>
        <div>
          <b>{t.label}</b>
          <span className="muted"> · {KIND_HINT[t.kind]} · {t.done} done</span>
          {t.url && <div className="sq-url">Opens <b>{host(t.url)}</b> <a href={t.url} target="_blank" rel="noreferrer noopener">{t.url.replace(/^https:\/\//, "").slice(0, 70)}</a></div>}
        </div>
        <span className="sq-pts"><Spark size={13} /> {t.points}</span>
      </div>
      {!self && t.mine === "open" && (
        <div className="sq-task-act">
          {needsNote && <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t.kind === "feedback" ? "What worked, what didn't, what you'd change (40+ characters)" : "Transaction hash, or a line on what you tried"} aria-label="Proof for this task" />}
          <button type="button" className="btn btn-gold btn-sm" disabled={busy || !!locked} onClick={() => claim(note)} title={locked ? "Verify your GitHub first" : undefined}>
            {locked ? "🔒 Verified builders only" : busy ? "Signing…" : t.kind === "follow" || t.kind === "join" ? "I did it" : "Send"}
          </button>
          {(t.kind === "follow" || t.kind === "join") && <span className="muted small">Lonca can&apos;t check this one, so the points wait 24 hours.</span>}
        </div>
      )}
    </li>
  );
}

function ShareForm({ busy, onCancel, onSave }: { busy: boolean; onCancel: () => void; onSave: (p: unknown) => void }) {
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [kind, setKind] = useState(2);
  const [social, setSocial] = useState({ site: "", x: "", github: "", discord: "", telegram: "" });
  const [tasks, setTasks] = useState<{ kind: TaskKind; label: string; url: string }[]>([{ kind: "try", label: "Try it on testnet", url: "" }, { kind: "feedback", label: "Tell us what confused you", url: "" }]);
  const set = (i: number, patch: Partial<(typeof tasks)[number]>) => setTasks(tasks.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <form className="tile sq-share" onSubmit={(e) => { e.preventDefault(); onSave({ name, blurb, kind, links: Object.values(social).map((s) => s.trim()).filter(Boolean), tasks }); }}>
      <div className="tile-head"><h2>Share your project</h2><button type="button" className="tile-link" onClick={onCancel}>Cancel</button></div>
      <div className="sq-grid">
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="Kumbara Wallet" /></label>
        <label>Branch
          <select value={kind} onChange={(e) => setKind(Number(e.target.value))}>{BRANCH.map((b, i) => <option key={b} value={i}>{b}</option>)}</select>
        </label>
        <label className="span2">What it does<textarea value={blurb} onChange={(e) => setBlurb(e.target.value)} maxLength={240} rows={2} required placeholder="A savings jar for USDC on Stellar, with passkey sign-in." /></label>
        <fieldset className="span2 sq-social-edit">
          <legend>Where people find you <span className="muted">full https links, all optional</span></legend>
          <label>Website<input value={social.site} onChange={(e) => setSocial({ ...social, site: e.target.value })} placeholder="https://yourproject.app" /></label>
          <label>X<input value={social.x} onChange={(e) => setSocial({ ...social, x: e.target.value })} placeholder="https://x.com/yourproject" /></label>
          <label>GitHub<input value={social.github} onChange={(e) => setSocial({ ...social, github: e.target.value })} placeholder="https://github.com/you/project" /></label>
          <label>Discord<input value={social.discord} onChange={(e) => setSocial({ ...social, discord: e.target.value })} placeholder="https://discord.gg/…" /></label>
          <label>Telegram<input value={social.telegram} onChange={(e) => setSocial({ ...social, telegram: e.target.value })} placeholder="https://t.me/…" /></label>
        </fieldset>
      </div>
      <h3>Support tasks</h3>
      <p className="muted small">Points are fixed by type: follow and join 5, feedback 15, testnet try 20. You can&apos;t set your own, so nobody can print points.</p>
      {tasks.map((t, i) => (
        <div key={i} className="sq-task-edit">
          <select value={t.kind} onChange={(e) => set(i, { kind: e.target.value as TaskKind })} aria-label="Task type">
            <option value="follow">Follow</option><option value="join">Join</option><option value="try">Try on testnet</option><option value="feedback">Feedback</option>
          </select>
          <input value={t.label} onChange={(e) => set(i, { label: e.target.value })} maxLength={80} aria-label="Task title" />
          <input value={t.url} onChange={(e) => set(i, { url: e.target.value })} placeholder={t.kind === "feedback" ? "Link (optional)" : "https://…"} aria-label="Task link" />
          <button type="button" className="tile-link" onClick={() => setTasks(tasks.filter((_, j) => j !== i))} aria-label="Remove task">Remove</button>
        </div>
      ))}
      <div className="sq-share-foot">
        {tasks.length < 6 && <button type="button" className="btn btn-line btn-sm" onClick={() => setTasks([...tasks, { kind: "follow", label: "Follow us on X", url: "" }])}>Add a task</button>}
        <button type="submit" className="btn btn-gold" disabled={busy}>{busy ? "Signing…" : "Sign and share"}</button>
      </div>
    </form>
  );
}
