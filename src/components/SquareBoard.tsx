"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";
import { GhostRows } from "./Ghost";
import { Bazaar, socialOf } from "./Bazaar";
import { ForumBoard } from "./Forum";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

export type TaskKind = "follow" | "join" | "try" | "feedback";
type Mine = "open" | "checking" | "done" | "rejected";
export type Task = { id: string; kind: TaskKind; label: string; url?: string; points: number; done: number; mine: Mine };
type Claim = { id: string; supporter: string; at: number; note?: string; hold?: "reciprocal" | "owner"; autoAt?: number; taskLabel: string; points: number };
export type Project = { id: string; owner: string; name: string; blurb: string; kind: number; links: string[]; tasks: Task[]; createdAt: number; featuredUntil?: number; boostedUntil?: number; backers: string[]; review: Claim[]; sample?: boolean };
export type Me = { earned: number; waiting: number; today: number; spent: number; available: number; verified: boolean; given: number; received: number; cap: number };
export type View = { projects: Project[]; me: Me | null; recent: { supporter: string; project: string; name: string; points: number; at: number }[]; rules: { cap: number; featureCost: number; featureHours: number; boostCost: number; boostHours: number; stalls: number; points: Record<TaskKind, number> } };
export type Faces = Record<string, { name?: string; avatar?: string }>;

export const BRANCH = ["Content", "Design", "Code", "Bug bounty"];
export const SLUG = ["content", "design", "code", "bug"];
export const kindHint = (t: T, k: TaskKind) => ({ follow: t("Follow an account"), join: t("Join a community"), try: t("Try the app on testnet"), feedback: t("Write honest feedback") })[k];
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
/** Time until `at`: "3h 20m left", or "3h 20m from now" with `from`. */
const left = (t: T, at: number, from = false) => {
  const s = at - Date.now() / 1000;
  if (s <= 0) return t("ending");
  const time = s < 3600 ? t("{m}m", { m: Math.ceil(s / 60) })
    : s < 2 * 86400 ? t("{h}h {m}m", { h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60) })
    : t("{d}d {h}h", { d: Math.floor(s / 86400), h: Math.floor((s % 86400) / 3600) });
  return from ? t("{time} from now", { time }) : t("{time} left", { time });
};

/** Fills `{name}` slots in a translated sentence with elements, e.g. a bold count or a link. */
export function rich(s: string, parts: Record<string, ReactNode>) {
  return s.split(/(\{\w+\})/).map((x, i) => {
    const k = /^\{(\w+)\}$/.exec(x)?.[1];
    return k && k in parts ? <Fragment key={i}>{parts[k]}</Fragment> : x;
  });
}

/** A star, not a seal: points are reputation, kept visually apart from prizes. */
export function Spark({ size = 16 }: { size?: number }) {
  return <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4z" /></svg>;
}

type Threads = Parameters<typeof ForumBoard>[0]["initial"];

/** The Bazaar page (/forum): the market of rented stalls on top, then projects to back and the help desk. */
export function SquareBoard({ initial, faces, threads }: { initial: View; faces: Faces; threads: Threads }) {
  const w = useWallet();
  const { t, f } = useT();
  const router = useRouter();
  const [view, setView] = useState<View>(initial);
  const [branch, setBranch] = useState(-1);
  const [sort, setSort] = useState<"top" | "new" | "backed" | "fewest">("top");
  const [tab, setTab] = useState<"projects" | "help">("projects");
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
  const openProject = (id: string) => router.push(`/forum/p/${encodeURIComponent(id)}`);
  // Older links like /forum#p-kumbara go to the project's own page.
  useEffect(() => { const m = /^#p-(.+)$/.exec(window.location.hash); if (m) router.replace(`/forum/p/${m[1]}`); }, [router]);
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
      <aside className="tile guild-side" aria-label={t("Your points and recent supporters")}>
        <div className="tile-head"><h2>{t("Your points")}</h2><button type="button" className="pill-link" onClick={() => (w.address ? setSharing(true) : w.openSignIn())}>{t("Share a project")}</button></div>
        <div className="points-card">
          <span className="points-label"><Spark /> {t("Guild points")} <span className="points-note">{t("reputation, not money")}</span></span>
          <b className="points-big">{me?.available ?? 0}</b>
          <span>{me ? t("{waiting} waiting · {spent} spent on stalls and boosts", { waiting: me.waiting, spent: me.spent }) : t("Sign in to collect points")}</span>
          <div className="points-cap" aria-label={t("Today {n} of {cap} points", { n: me?.today ?? 0, cap: view.rules.cap })}>
            <span className="points-cap-label"><span>{t("Today")}</span><span>{me?.today ?? 0} / {view.rules.cap}</span></span>
            <span className="points-bar"><span style={{ width: `${Math.min(100, ((me?.today ?? 0) / view.rules.cap) * 100)}%` }} /></span>
          </div>
          {w.address && me && !me.verified && (
            <Link href="/me/profile" className="points-lock">🔒 {t("Verify your GitHub to earn points. Unverified accounts can browse but not collect.")}</Link>
          )}
          {me?.verified && <span className="points-ok">{t("Verified builder: your support counts")}</span>}
        </div>
        {me && <p className="mutual">{rich(me.given === 1 ? t("You backed {n} project") : t("You backed {n} projects"), { n: <b>{me.given}</b> })}; {rich(me.received === 1 ? t("yours got {n} backer.") : t("yours got {n} backers."), { n: <b>{me.received}</b> })}</p>}

        <section aria-labelledby="sq-recent">
            <div className="tile-head"><h2 id="sq-recent">{t("Recent supporters")}</h2></div>
            {view.recent.length === 0 && <GhostRows n={3} note={t("Supporters show up here as people back projects.")} />}
            <ul className="earned">
              {view.recent.map((r) => (
                <li key={r.supporter + r.project + r.at}>
                  <Identicon address={r.supporter} size={40} src={faces[r.supporter]?.avatar} />
                  <a href={`/u/${r.supporter}`} className="earned-who"><b>{nameOf(r.supporter)}</b><span>{t("backed {name}", { name: r.name })}</span></a>
                  <span className="earned-amt pts"><b>+{r.points}</b><small>{f.relative(r.at)}</small></span>
                </li>
              ))}
            </ul>
          </section>

        <section className="sq-rules">
          <h2>{t("How points stay honest")}</h2>
          <ul>
            <li>{t("Only verified builders earn points.")}</li>
            <li>{t("Follow and join tasks wait 24 hours; the owner can reject them.")}</li>
            <li>{t("Two accounts that keep backing each other go to the owner for a check.")}</li>
            <li>{t("At most {cap} points a day per person.", { cap: view.rules.cap })}</li>
            <li>{t("A day in a bazaar stall costs {stall} points; a {hours}-hour boost up the list costs {boost}.", { stall: view.rules.featureCost, hours: view.rules.boostHours, boost: view.rules.boostCost })}</li>
          </ul>
        </section>
      </aside>

      <main className="guild-main">
        {msg && <p className={`sq-msg sq-${msg.tone}`} role="status">{msg.text}</p>}

        {sharing && w.address && (
          <ShareForm busy={busy === "share"} onCancel={() => setSharing(false)} onSave={async (project) => { if (await act("share", { op: "project", project }, t("Your project is on the Square."))) setSharing(false); }} />
        )}

        {mine.length > 0 && (
          <section className="tile" aria-labelledby="sq-mine">
            <div className="tile-head"><h2 id="sq-mine">{t("Your projects")}</h2><span className="muted">{t("{n} points to spend", { n: me?.available ?? 0 })}</span></div>
            <div className="sq-mine">
              {mine.map((p) => (
                <div key={p.id} className="sq-mine-row">
                  <span className={`sq-mono dal-${SLUG[p.kind]}`}>{p.name.slice(0, 1).toUpperCase()}</span>
                  <span className="sq-mine-body"><b>{p.name}</b><span className="muted">{p.backers.length === 1 ? t("1 backer") : t("{n} backers", { n: p.backers.length })} · {t("{n} to review", { n: p.review.length })}{(p.featuredUntil ?? 0) > now ? ` · ${t("in the bazaar, {time}", { time: left(t, p.featuredUntil!) })}` : ""}{(p.boostedUntil ?? 0) > now ? ` · ${t("boosted, {time}", { time: left(t, p.boostedUntil!) })}` : ""}</span></span>
                  <span className="sq-mine-actions">
                    <button type="button" className="btn btn-line btn-sm" disabled={busy === `b${p.id}` || (me?.available ?? 0) < view.rules.boostCost}
                      onClick={() => act(`b${p.id}`, { op: "boost", project: p.id }, t("{name} moves up the list for {n} hours.", { name: p.name, n: view.rules.boostHours }))}
                      title={(me?.available ?? 0) < view.rules.boostCost ? t("Needs {n} points", { n: view.rules.boostCost }) : undefined}>
                      <Spark size={13} /> {t("Boost")} · {view.rules.boostCost}
                    </button>
                    <button type="button" className="btn btn-line btn-sm" disabled={busy === `f${p.id}` || (me?.available ?? 0) < view.rules.featureCost}
                      onClick={() => act(`f${p.id}`, { op: "feature", project: p.id }, t("{name} has a bazaar stall for {n} hours.", { name: p.name, n: view.rules.featureHours }))}
                      title={(me?.available ?? 0) < view.rules.featureCost ? t("Needs {n} points", { n: view.rules.featureCost }) : undefined}>
                      <Spark size={13} /> {t("Stall")} · {view.rules.featureCost}
                    </button>
                  </span>
                </div>
              ))}
            </div>
            {mine.some((p) => p.review.length) && (
              <div className="sq-review">
                <h3>{t("Waiting for your check")}</h3>
                {mine.flatMap((p) => p.review.map((c) => ({ ...c, pname: p.name }))).map((c) => (
                  <div key={c.id} className="sq-review-row">
                    <Identicon address={c.supporter} size={32} src={faces[c.supporter]?.avatar} />
                    <div>
                      <b>{nameOf(c.supporter)}</b> <span className="muted">· {t("{task} on {project}", { task: c.taskLabel, project: c.pname })} · +{c.points}</span>
                      {c.hold === "reciprocal" && <span className="sq-flag">{t("You two back each other: check it is real")}</span>}
                      {c.autoAt && <span className="sq-flag soft">{t("Counts {time} unless you reject it", { time: left(t, c.autoAt, true) })}</span>}
                      {c.note && <p className="sq-note">{c.note}</p>}
                    </div>
                    <div className="sq-review-actions">
                      <button type="button" className="btn btn-gold btn-sm" disabled={!!busy} onClick={() => act(`r${c.id}`, { op: "review", claim: c.id, approve: true }, t("Approved."))}>{t("Approve")}</button>
                      <button type="button" className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(`r${c.id}`, { op: "review", claim: c.id, approve: false }, t("Rejected; no points given."))}>{t("Reject")}</button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="forum-tabs" role="tablist" aria-label={t("Bazaar sections")} id="projects">
          <button type="button" role="tab" aria-selected={tab === "projects"} onClick={() => setTab("projects")}>{t("Projects")} <span className="dtabs-count">{view.projects.length}</span></button>
          <button type="button" role="tab" aria-selected={tab === "help"} onClick={() => setTab("help")}>{t("Help desk")} <span className="dtabs-count">{threads.length}</span></button>
          <button type="button" className="btn btn-gold btn-sm forum-tabs-cta" onClick={() => (w.address ? setSharing(true) : w.openSignIn())}>{t("Share your project")}</button>
        </div>

        {tab === "help" ? <ForumBoard initial={threads} faces={faces} embedded /> : (
        <section className="tile" aria-labelledby="sq-feed">
          <div className="tile-head">
            <h2 id="sq-feed">{branch < 0 ? t("Projects") : t("{branch} projects", { branch: t(BRANCH[branch]) })}</h2>
            <div className="order-tools">
              <div className="seg-small" role="group" aria-label={t("Branch")}>
                <button type="button" aria-pressed={branch < 0} onClick={() => setBranch(-1)}>{t("All")}</button>
                {BRANCH.map((b, i) => <button key={b} type="button" aria-pressed={branch === i} onClick={() => setBranch(i)}>{t(b)}</button>)}
              </div>
              <label className="sr" htmlFor="sq-sort">{t("Sort")}</label>
              <select id="sq-sort" className="sq-select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="top">{t("Top")}</option><option value="new">{t("Newest")}</option><option value="backed">{t("Most backed")}</option><option value="fewest">{t("Needs backers")}</option>
              </select>
            </div>
          </div>
          {list.length > 0 && (
            <ul className="sq-list">
              {list.map((p) => (
                <ProjectCard key={p.id} p={p} faces={faces} self={p.owner === w.address} />
              ))}
            </ul>
          )}
          {list.length < 4 && (
            // Free project slots: dashed and marked "+", so they don't read as rows still loading.
            <div className="sq-free">
              <ul className="sq-free-slots">
                {Array.from({ length: 4 - list.length }, (_, i) => (
                  <li key={i}>
                    <button type="button" className="sq-free-slot" onClick={() => (w.address ? setSharing(true) : w.openSignIn())}>
                      <span className="sq-free-plus" aria-hidden>+</span>
                      <span className="sq-free-text"><b>{t("This spot is free")}</b><small>{t("Share your project")}</small></span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="ghost-note">{list.length ? t("Room for more projects. Share yours and it lands here.") : t("No projects here yet. Share yours and it lands here.")}</p>
            </div>
          )}
        </section>
        )}
      </main>
    </div>
    </>
  );
}

function ProjectCard({ p, faces, self }: { p: Project; faces: Faces; self: boolean }) {
  const { t } = useT();
  const doneCount = p.tasks.filter((x) => x.mine === "done").length;
  const pts = p.tasks.filter((x) => x.mine === "open").reduce((a, x) => a + x.points, 0);
  return (
    <li id={`p-${p.id}`} className={`sq-card${(p.boostedUntil ?? 0) > Date.now() / 1000 ? " is-boosted" : ""}`}>
      <Link className="sq-card-head" href={`/forum/p/${encodeURIComponent(p.id)}`}>
        <span className={`sq-mono dal-${SLUG[p.kind]}`}>{p.name.slice(0, 1).toUpperCase()}</span>
        <span className="sq-card-body">
          <span className="order-sponsor">{faces[p.owner]?.name ?? short(p.owner)}{(p.boostedUntil ?? 0) > Date.now() / 1000 && <span className="sq-boosted"><Spark size={11} /> {t("Boosted")}</span>}</span>
          <span className="order-title">{p.name}{p.sample && <span className="sample-tag" title={t("Made-up project to show how the bazaar works; its links are not real.")}>{t("Example")}</span>}</span>
          <span className="sq-blurb">{p.blurb}</span>
          <span className="order-tags">
            <span className={`dal-chip dal-${SLUG[p.kind]}`}>{t(BRANCH[p.kind])}</span>
            {p.links.length > 0 && <span className="sq-socials">{p.links.map((l) => t(socialOf(l).label)).join(" · ")}</span>}
            <span className="muted">{p.tasks.length === 1 ? t("1 task") : t("{n} tasks", { n: p.tasks.length })} · {t("{done}/{n} done by you", { done: doneCount, n: p.tasks.length })}</span>
            <span className="sq-backers">{p.backers.slice(0, 4).map((a) => <Identicon key={a} address={a} size={22} src={faces[a]?.avatar} />)} <span className="muted">{p.backers.length === 1 ? t("1 backer") : t("{n} backers", { n: p.backers.length })}</span></span>
          </span>
        </span>
        <span className="sq-earn">{self ? <><b>{t("Yours")}</b><small>{t("manage above")}</small></> : <><b><Spark size={14} /> {pts}</b><small>{t("points open")}</small></>}</span>
      </Link>
    </li>
  );
}

export function TaskRow({ task, self, me, busy, claim }: { task: Task; self: boolean; me: Me | null; busy: boolean; claim: (note: string) => Promise<unknown> }) {
  const { t } = useT();
  const [note, setNote] = useState("");
  const needsNote = task.kind === "feedback" || task.kind === "try";
  const state = { open: t("Open"), checking: t("Checking"), done: t("Done"), rejected: t("Rejected") }[task.mine];
  const locked = me && !me.verified;
  return (
    <li className={`sq-task sq-${task.mine}`}>
      <div className="sq-task-main">
        <span className={`sq-state st-${task.mine}`}>{state}</span>
        <div>
          <b>{task.label}</b>
          <span className="muted"> · {kindHint(t, task.kind)} · {t("{n} done", { n: task.done })}</span>
          {task.url && <div className="sq-url">{t("Opens")} <b>{host(task.url)}</b> <a href={task.url} target="_blank" rel="noreferrer noopener">{task.url.replace(/^https:\/\//, "")}</a></div>}
        </div>
        <span className="sq-pts"><Spark size={13} /> {task.points}</span>
      </div>
      {!self && task.mine === "open" && (
        <div className="sq-task-act">
          {needsNote && <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder={task.kind === "feedback" ? t("What worked, what didn't, what you'd change (40+ characters)") : t("Transaction hash, or a line on what you tried")} aria-label={t("Proof for this task")} />}
          <button type="button" className="btn btn-gold btn-sm" disabled={busy || !!locked} onClick={() => claim(note)} title={locked ? t("Verify your GitHub first") : undefined}>
            {locked ? `🔒 ${t("Verified builders only")}` : busy ? t("Signing…") : task.kind === "follow" || task.kind === "join" ? t("I did it") : t("Send")}
          </button>
          {(task.kind === "follow" || task.kind === "join") && <span className="muted small">{t("Lonca can't check this one, so the points wait 24 hours.")}</span>}
        </div>
      )}
    </li>
  );
}

function ShareForm({ busy, onCancel, onSave }: { busy: boolean; onCancel: () => void; onSave: (p: unknown) => void }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [blurb, setBlurb] = useState("");
  const [kind, setKind] = useState(2);
  const [social, setSocial] = useState({ site: "", x: "", github: "", discord: "", telegram: "" });
  const [tasks, setTasks] = useState<{ kind: TaskKind; label: string; url: string }[]>(() => [{ kind: "try", label: t("Try it on testnet"), url: "" }, { kind: "feedback", label: t("Tell us what confused you"), url: "" }]);
  const set = (i: number, patch: Partial<(typeof tasks)[number]>) => setTasks(tasks.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <form className="tile sq-share" onSubmit={(e) => { e.preventDefault(); onSave({ name, blurb, kind, links: Object.values(social).map((s) => s.trim()).filter(Boolean), tasks }); }}>
      <div className="tile-head"><h2>{t("Share your project")}</h2><button type="button" className="tile-link" onClick={onCancel}>{t("Cancel")}</button></div>
      <div className="sq-grid">
        <label>{t("Name")}<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required placeholder="Kumbara Wallet" /></label>
        <label>{t("Branch")}
          <select value={kind} onChange={(e) => setKind(Number(e.target.value))}>{BRANCH.map((b, i) => <option key={b} value={i}>{t(b)}</option>)}</select>
        </label>
        <label className="span2">{t("What it does")}<textarea value={blurb} onChange={(e) => setBlurb(e.target.value)} maxLength={240} rows={2} required placeholder={t("A savings jar for USDC on Stellar, with passkey sign-in.")} /></label>
        <fieldset className="span2 sq-social-edit">
          <legend>{t("Where people find you")} <span className="muted">{t("full https links, all optional")}</span></legend>
          <label>{t("Website")}<input value={social.site} onChange={(e) => setSocial({ ...social, site: e.target.value })} placeholder="https://yourproject.app" /></label>
          <label>X<input value={social.x} onChange={(e) => setSocial({ ...social, x: e.target.value })} placeholder="https://x.com/yourproject" /></label>
          <label>GitHub<input value={social.github} onChange={(e) => setSocial({ ...social, github: e.target.value })} placeholder="https://github.com/you/project" /></label>
          <label>Discord<input value={social.discord} onChange={(e) => setSocial({ ...social, discord: e.target.value })} placeholder="https://discord.gg/…" /></label>
          <label>Telegram<input value={social.telegram} onChange={(e) => setSocial({ ...social, telegram: e.target.value })} placeholder="https://t.me/…" /></label>
        </fieldset>
      </div>
      <h3>{t("Support tasks")}</h3>
      <p className="muted small">{t("Points are fixed by type: follow and join 5, feedback 15, testnet try 20. You can't set your own, so nobody can print points.")}</p>
      {tasks.map((x, i) => (
        <div key={i} className="sq-task-edit">
          <select value={x.kind} onChange={(e) => set(i, { kind: e.target.value as TaskKind })} aria-label={t("Task type")}>
            <option value="follow">{t("Follow")}</option><option value="join">{t("Join")}</option><option value="try">{t("Try on testnet")}</option><option value="feedback">{t("Feedback")}</option>
          </select>
          <input value={x.label} onChange={(e) => set(i, { label: e.target.value })} maxLength={80} aria-label={t("Task title")} />
          <input value={x.url} onChange={(e) => set(i, { url: e.target.value })} placeholder={x.kind === "feedback" ? t("Link (optional)") : "https://…"} aria-label={t("Task link")} />
          <button type="button" className="tile-link" onClick={() => setTasks(tasks.filter((_, j) => j !== i))} aria-label={t("Remove task")}>{t("Remove")}</button>
        </div>
      ))}
      <div className="sq-share-foot">
        {tasks.length < 6 && <button type="button" className="btn btn-line btn-sm" onClick={() => setTasks([...tasks, { kind: "follow", label: t("Follow us on X"), url: "" }])}>{t("Add a task")}</button>}
        <button type="submit" className="btn btn-gold" disabled={busy}>{busy ? t("Signing…") : t("Sign and share")}</button>
      </div>
    </form>
  );
}
