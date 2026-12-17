"use client";
import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { api } from "./wallet";
import { GhostRows } from "./Ghost";
import { KIND_LABEL } from "@/lib/format";
import { FORUM_TAGS } from "@/lib/forum";
import type { AdminView } from "@/lib/server/admin";

type State = ({ admin: true } & AdminView) | { admin: false };
type Act = (key: string, action: Record<string, unknown>) => Promise<boolean>;
type Tab = "overview" | "users" | "bounties" | "forum" | "sponsors" | "grants" | "create";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" }, { id: "users", label: "Users" }, { id: "bounties", label: "Bounties" },
  { id: "forum", label: "Forum" }, { id: "sponsors", label: "Sponsors" }, { id: "grants", label: "Grants" }, { id: "create", label: "Post as Lonca" },
];
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const usd = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const day = (s: number) => new Date(s * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const STATE: Record<string, string> = { open: "Open", judging: "Judging", awarded: "Paid", settled: "Settled" };
const APP_STATUS = ["received", "shortlisted", "approved", "declined"] as const;
const CATS = ["content", "design", "code", "bug"] as const;

/** The team's desk, behind the admin username and password. */
export function AdminPanel() {
  const [state, setState] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(function load() {
    api<State>("/api/admin").then((s) => setState(s)).catch((e) => { setNote({ ok: false, text: e instanceof Error ? e.message : String(e) }); setTimeout(load, 4000); });
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const fromHash = () => { const h = window.location.hash.slice(1); if (TABS.some((x) => x.id === h)) setTab(h as Tab); };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const act: Act = async (key, action) => {
    setBusy(key); setNote(null);
    try {
      const r = await api<{ message: string }>("/api/admin", { action });
      setNote({ ok: true, text: r.message }); load(); return true;
    } catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : String(e) }); return false; }
    finally { setBusy(null); }
  };
  const signOut = async () => { await fetch("/api/admin/login", { method: "DELETE" }); setState({ admin: false }); };

  if (!state) return <>{note && <p className="form-error" role="status">{note.text}</p>}<GhostRows n={4} /></>;
  if (!state.admin) return <Login onIn={load} />;

  return (
    <div className="admin">
      <div className="tabs" role="tablist">
        {TABS.map((x) => (
          <a key={x.id} role="tab" href={`#${x.id}`} aria-selected={tab === x.id} onClick={(e) => { e.preventDefault(); setTab(x.id); history.replaceState(null, "", `#${x.id}`); }}>
            {x.label}{x.id === "users" && <span className="count">{state.users.length}</span>}
          </a>
        ))}
        <button className="btn btn-ghost btn-sm admin-out" onClick={signOut}>Sign out</button>
      </div>
      {note && <p className={note.ok ? "notice" : "form-error"} role="status">{note.text}</p>}
      {tab === "overview" && <Overview s={state} />}
      {tab === "users" && <Users s={state} busy={busy} act={act} />}
      {tab === "bounties" && <Bounties s={state} busy={busy} act={act} />}
      {tab === "forum" && <ForumTab s={state} busy={busy} act={act} />}
      {tab === "sponsors" && <Sponsors s={state} busy={busy} act={act} />}
      {tab === "grants" && <GrantsTab s={state} busy={busy} act={act} />}
      {tab === "create" && <Create busy={busy} act={act} />}
    </div>
  );
}

type S = { admin: true } & AdminView;
type P = { s: S; busy: string | null; act: Act };

/** A delete button that asks once more in place, instead of a browser dialog. */
function Del({ k, busy, run, label = "Delete" }: { k: string; busy: string | null; run: () => void; label?: string }) {
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!sure) return; const t = setTimeout(() => setSure(false), 4000); return () => clearTimeout(t); }, [sure]);
  return (
    <button type="button" className={`btn btn-sm ${sure ? "btn-danger" : "btn-ghost"}`} disabled={!!busy} onClick={() => (sure ? (setSure(false), run()) : setSure(true))}>
      {busy === k ? "Deleting…" : sure ? "Sure? Delete" : label}
    </button>
  );
}

function Panel({ title, children, side }: { title: string; children: ReactNode; side?: ReactNode }) {
  return <section className="block"><div className="admin-head"><h2>{title}</h2>{side}</div>{children}</section>;
}

function Overview({ s }: { s: S }) {
  const t = s.totals;
  return (
    <>
      <dl className="app-stats admin-stats">
        <div><dt>Bounties</dt><dd>{t.bounties}<small> · {t.listed} on board</small></dd></div>
        <div><dt>Open now</dt><dd>{t.open}</dd></div>
        <div><dt>USDC locked</dt><dd>{usd(t.locked)}</dd></div>
        <div><dt>Entries</dt><dd>{t.entries}</dd></div>
        <div><dt>Users</dt><dd>{s.users.length}<small> · {t.people} profiles</small></dd></div>
        <div><dt>Forum</dt><dd>{t.threads}<small> posts · {t.projects} projects</small></dd></div>
        <div><dt>Waiting on you</dt><dd>{t.disputes + t.grants}<small> · {t.disputes} appeals · {t.grants} grants</small></dd></div>
        <div><dt>Support checks</dt><dd>{t.pendingClaims}</dd></div>
      </dl>
      <div className="admin-grid">
        <Panel title="System">
          <ul className="admin-checks">
            {s.checks.map((c) => <li key={c.name} className={c.ok ? (c.warn ? "warn" : "ok") : "bad"}><b>{c.name}</b><span>{c.detail}</span><small>{c.ms} ms</small></li>)}
          </ul>
        </Panel>
        <Panel title="Latest on chain">
          <ul className="admin-feed">
            {s.activity.map((a) => (
              <li key={a.tx + a.kind + (a.who ?? "")}>
                <span className={`af-kind af-${a.kind}`}>{a.kind}</span>
                <Link href={`/b/${a.id}`}>#{a.id}</Link>
                {a.who ? <Link className="muted" href={`/u/${a.who}`}>{short(a.who)}</Link> : <span />}
                {a.amount ? <b>{usd(a.amount)} USDC</b> : <span />}
                <a className="muted small" href={`https://stellar.expert/explorer/testnet/tx/${a.tx}`} target="_blank" rel="noreferrer">tx ↗</a>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}

function Users({ s, busy, act }: P) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return k ? s.users.filter((u) => [u.address, u.name ?? "", u.github ?? ""].some((x) => x.toLowerCase().includes(k))) : s.users;
  }, [s.users, q]);
  return (
    <Panel title="Users" side={<div className="admin-head-side"><input className="admin-search" type="search" placeholder="Search by name, address or GitHub" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" /><button className="btn btn-gold btn-sm admin-add" onClick={() => setAdding(adding === null ? "" : null)}>{adding === null ? "+ Add" : "Close"}</button></div>}>
      {adding !== null && (
        <div className="admin-new">
          <form className="admin-inline" onSubmit={(e) => e.preventDefault()}>
            <input autoFocus placeholder="Stellar address of the account: G…" value={adding} onChange={(e) => setAdding(e.target.value.trim())} />
          </form>
          {/^G[A-Z2-7]{55}$/.test(adding) && <UserForm address={adding} initial={s.users.find((u) => u.address === adding)?.profile ?? null} busy={busy} act={act} done={() => setAdding(null)} />}
        </div>
      )}
      <p className="muted small">Editing or deleting changes what Lonca keeps off chain: the profile, picture and GitHub link. Wins, entries and payments are on Stellar and stay. &ldquo;Hide on Masters&rdquo; keeps test or team wallets off the leaderboard.</p>
      <div className="table-wrap">
        <table className="sponsor-table admin-table">
          <thead><tr><th>User</th><th>GitHub</th><th>Won</th><th>Wins</th><th>Entries</th><th>Posted</th><th /></tr></thead>
          <tbody>
            {list.map((u) => (
              <Fragment key={u.address}>
                <tr className={u.hidden ? "off" : undefined}>
                  <td><Link href={`/u/${u.address}`}>{u.name ?? short(u.address)}</Link>{u.agent && <span className="admin-tag">agent</span>}{u.address === s.lonca && <span className="admin-tag">Lonca</span>}{u.hidden && <span className="admin-tag">off Masters</span>}{u.name && <small className="mono">{short(u.address)}</small>}</td>
                  <td>{u.github ? <a className="inline-link" href={`https://github.com/${u.github}`} target="_blank" rel="noreferrer">{u.github}</a> : <span className="muted">—</span>}</td>
                  <td>{usd(u.earned)}</td><td>{u.wins}</td><td>{u.entries}</td><td>{u.posted}</td>
                  <td className="admin-cell-actions"><div className="admin-actions">
                    <button className="btn btn-line btn-sm" onClick={() => setOpen(open === u.address ? null : u.address)}>{open === u.address ? "Close" : "Edit"}</button>
                    <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(`m${u.address}`, { op: "masters", address: u.address, hidden: !u.hidden })}>{u.hidden ? "Show on Masters" : "Hide on Masters"}</button>
                    {(u.profile || u.github) && <Del k={`du${u.address}`} busy={busy} run={() => act(`du${u.address}`, { op: "deleteUser", address: u.address })} />}
                  </div></td>
                </tr>
                {open === u.address && <tr className="admin-edit-row"><td colSpan={7}><UserForm address={u.address} initial={u.profile} busy={busy} act={act} done={() => setOpen(null)} /></td></tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {!list.length && <p className="muted">No one matches that.</p>}
    </Panel>
  );
}

function UserForm({ address, initial, busy, act, done }: { address: string; initial: S["users"][number]["profile"]; busy: string | null; act: Act; done: () => void }) {
  const [f, setF] = useState({
    name: initial?.name ?? "", bio: initial?.bio ?? "", skills: (initial?.skills ?? []).join(", "),
    x: initial?.links.x ?? "", github: initial?.links.github ?? "", site: initial?.links.site ?? "", passport: initial?.links.passport ?? "",
  });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await act(`eu${address}`, { op: "editUser", address, profile: { name: f.name, bio: f.bio, skills: f.skills.split(",").map((x) => x.trim()).filter(Boolean), links: { x: f.x, github: f.github, site: f.site, passport: f.passport } } });
    if (ok) done();
  };
  return (
    <form className="admin-form admin-subform" onSubmit={save}>
      <div className="admin-row">
        <label>Name<input maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Skills (comma separated)<input value={f.skills} onChange={(e) => setF({ ...f, skills: e.target.value })} /></label>
      </div>
      <label>Bio<textarea rows={2} maxLength={280} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></label>
      <div className="admin-row">
        <label>X<input value={f.x} onChange={(e) => setF({ ...f, x: e.target.value })} placeholder="https://x.com/…" /></label>
        <label>GitHub<input value={f.github} onChange={(e) => setF({ ...f, github: e.target.value })} placeholder="https://github.com/…" /></label>
        <label>Website<input value={f.site} onChange={(e) => setF({ ...f, site: e.target.value })} placeholder="https://" /></label>
        <label>Passport<input value={f.passport} onChange={(e) => setF({ ...f, passport: e.target.value })} placeholder="https://…stellarpassport.xyz/…" /></label>
      </div>
      <div className="admin-actions start"><button className="btn btn-gold btn-sm" disabled={!!busy}>{busy === `eu${address}` ? "Saving…" : "Save profile"}</button><button type="button" className="btn btn-ghost btn-sm" onClick={done}>Cancel</button></div>
    </form>
  );
}

function Bounties({ s, busy, act }: P) {
  const [adding, setAdding] = useState(false);
  return (
    <Panel title="Bounties" side={<button className="btn btn-gold btn-sm admin-add" onClick={() => setAdding(!adding)}>{adding ? "Close" : "+ Add"}</button>}>
      {adding && <div className="admin-new"><BountyForm busy={busy} act={act} /></div>}
      <p className="muted small">A bounty&apos;s title, prize, deadline and brief are fixed in the contract, so they can&apos;t be edited here; that is what makes the escrow trustworthy. You can take one off the board (its prize stays locked, its link keeps working), run the payouts a closed bounty owes, or add a new one, posted and funded by Lonca.</p>
      <div className="table-wrap">
        <table className="sponsor-table admin-table">
          <thead><tr><th>Bounty</th><th>Type</th><th>Prize</th><th>Entries</th><th>State</th><th>Ends</th><th /></tr></thead>
          <tbody>
            {s.bounties.map((b) => (
              <tr key={b.id} className={b.listed ? undefined : "off"}>
                <td><Link href={`/b/${b.id}`}>#{b.id} {b.title}</Link><small>{b.sponsorName}{!b.listed && " · off the board"}{b.disputes > 0 && ` · ${b.disputes} appeal${b.disputes > 1 ? "s" : ""}`}</small></td>
                <td>{KIND_LABEL[b.kind]}</td><td>{usd(b.total)}</td><td>{b.entries}{b.agents > 0 && <small> · {b.agents} AI</small>}</td>
                <td><span className={`admin-state st-${b.status}`}>{STATE[b.status]}</span></td><td>{day(b.deadline)}</td>
                <td className="admin-cell-actions"><div className="admin-actions">
                  {b.brief && <button className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(`list${b.id}`, { op: "list", id: b.id, listed: !b.listed })}>{busy === `list${b.id}` ? "Saving…" : b.listed ? "Take off board" : "Put on board"}</button>}
                  {b.status !== "open" && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(`pay${b.id}`, { op: "payout", id: b.id })}>{busy === `pay${b.id}` ? "Paying…" : "Pay owed"}</button>}
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

function ForumTab({ s, busy, act }: P) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (k: string) => setOpen(open === k ? null : k);
  return (
    <div className="admin-grid">
      <Panel title="Posts" side={<button className="btn btn-gold btn-sm admin-add" onClick={() => toggle("+post")}>{open === "+post" ? "Close" : "+ Add"}</button>}>
        {open === "+post" && <div className="admin-new"><ThreadForm busy={busy} k="post" label="Post as Lonca" submit={async (thread) => { const ok = await act("post", { op: "post", thread }); if (ok) setOpen(null); return ok; }} /></div>}
        <ul className="admin-list">
          {s.threads.map((t) => (
            <li key={t.id} className={t.hidden ? "off" : undefined}>
              <div className="admin-li-top">
                <div><Link href={`/forum/${t.id}`}>{t.title}</Link><small>{short(t.author)} · {t.replies.length} replies · {day(t.at)}{t.sample && " · sample"}{t.hidden && " · hidden"}</small></div>
                <div className="admin-actions">
                  <button className="btn btn-line btn-sm" onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? "Close" : "Edit"}</button>
                  <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(`t${t.id}`, { op: "thread", id: t.id, hidden: !t.hidden })}>{t.hidden ? "Restore" : "Hide"}</button>
                  <Del k={`dt${t.id}`} busy={busy} run={() => act(`dt${t.id}`, { op: "deleteThread", id: t.id })} />
                </div>
              </div>
              {open === t.id && (
                <>
                  <ThreadForm initial={t} busy={busy} submit={(thread) => act(`et${t.id}`, { op: "editThread", id: t.id, thread })} label="Save post" k={`et${t.id}`} />
                  {t.replies.length > 0 && (
                    <ul className="admin-replies">
                      {t.replies.map((r) => (
                        <li key={r.id}><div><small>{short(r.author)} · {day(r.at)}</small><p>{r.body}</p></div><Del k={`dr${r.id}`} busy={busy} run={() => act(`dr${r.id}`, { op: "deleteReply", thread: t.id, reply: r.id })} /></li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Projects" side={<button className="btn btn-gold btn-sm admin-add" onClick={() => toggle("+project")}>{open === "+project" ? "Close" : "+ Add"}</button>}>
        {open === "+project" && <div className="admin-new"><ProjectForm busy={busy} k="project" label="Add as Lonca" withTasks submit={async (project) => { const ok = await act("project", { op: "addProject", project }); if (ok) setOpen(null); return ok; }} /></div>}
        <ul className="admin-list">
          {s.projects.map((p) => (
            <li key={p.id} className={p.hidden ? "off" : undefined}>
              <div className="admin-li-top">
                <div><Link href={`/forum/p/${p.id}`}>{p.name}</Link><small>{short(p.owner)} · {p.backers} backers · {day(p.createdAt)}{p.sample && " · sample"}{p.hidden && " · hidden"}</small></div>
                <div className="admin-actions">
                  <button className="btn btn-line btn-sm" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? "Close" : "Edit"}</button>
                  <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(`p${p.id}`, { op: "project", id: p.id, hidden: !p.hidden })}>{p.hidden ? "Restore" : "Hide"}</button>
                  <Del k={`dp${p.id}`} busy={busy} run={() => act(`dp${p.id}`, { op: "deleteProject", id: p.id })} />
                </div>
              </div>
              {open === p.id && <ProjectForm initial={p} busy={busy} k={`ep${p.id}`} label="Save project" submit={(project) => act(`ep${p.id}`, { op: "editProject", id: p.id, project })} />}
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

type ThreadIn = { title: string; body: string; tag: string; link: string };
function ThreadForm({ initial, busy, submit, label, k }: { initial?: ThreadIn; busy: string | null; submit: (t: Record<string, unknown>) => Promise<boolean>; label: string; k: string }) {
  const empty = { title: "", body: "", tag: "feedback", link: "" };
  const [p, setP] = useState<ThreadIn>(initial ? { title: initial.title, body: initial.body, tag: initial.tag, link: initial.link } : empty);
  const go = async (e: FormEvent) => { e.preventDefault(); if ((await submit({ title: p.title, body: p.body, tag: p.tag, link: p.link || undefined })) && !initial) setP(empty); };
  return (
    <form className="admin-form admin-subform" onSubmit={go}>
      <label>Title<input required minLength={8} maxLength={100} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></label>
      <label>Kind of help<select value={p.tag} onChange={(e) => setP({ ...p, tag: e.target.value })}>{FORUM_TAGS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
      <label>Post<textarea required minLength={30} rows={5} value={p.body} onChange={(e) => setP({ ...p, body: e.target.value })} /></label>
      <label>Link (optional)<input type="url" value={p.link} onChange={(e) => setP({ ...p, link: e.target.value })} placeholder="https://" /></label>
      <button className="btn btn-gold btn-sm" disabled={!!busy}>{busy === k ? "Saving…" : label}</button>
    </form>
  );
}

type ProjectIn = { name: string; blurb: string; kind: number; links: string[] };
function ProjectForm({ initial, busy, submit, label, k, withTasks }: { initial?: ProjectIn; busy: string | null; submit: (p: Record<string, unknown>) => Promise<boolean>; label: string; k: string; withTasks?: boolean }) {
  const empty = { name: "", blurb: "", kind: 2, links: "", taskUrl: "" };
  const [pr, setPr] = useState(initial ? { name: initial.name, blurb: initial.blurb, kind: initial.kind, links: initial.links.join("\n"), taskUrl: "" } : empty);
  const go = async (e: FormEvent) => {
    e.preventDefault();
    const links = pr.links.split("\n").map((x) => x.trim()).filter(Boolean);
    const body: Record<string, unknown> = { name: pr.name, blurb: pr.blurb, kind: pr.kind, links };
    if (withTasks) body.tasks = [{ kind: "try", url: pr.taskUrl || links[0] }, { kind: "feedback" }];
    if ((await submit(body)) && !initial) setPr(empty);
  };
  return (
    <form className="admin-form admin-subform" onSubmit={go}>
      <label>Name<input required minLength={2} maxLength={60} value={pr.name} onChange={(e) => setPr({ ...pr, name: e.target.value })} /></label>
      <label>One sentence on what it does<input required minLength={10} maxLength={240} value={pr.blurb} onChange={(e) => setPr({ ...pr, blurb: e.target.value })} /></label>
      <label>Branch<select value={pr.kind} onChange={(e) => setPr({ ...pr, kind: Number(e.target.value) })}>{KIND_LABEL.map((x, i) => <option key={x} value={i}>{x}</option>)}</select></label>
      <label>Links (one per line: website, X, GitHub…)<textarea rows={3} required={withTasks} value={pr.links} onChange={(e) => setPr({ ...pr, links: e.target.value })} placeholder="https://" /></label>
      {withTasks && <p className="muted small">It starts with two support tasks: try it on testnet (the first link) and write feedback.</p>}
      <button className="btn btn-gold btn-sm" disabled={!!busy}>{busy === k ? "Saving…" : label}</button>
    </form>
  );
}

function Sponsors({ s, busy, act }: P) {
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  return (
    <Panel title="Sponsors" side={<button className="btn btn-gold btn-sm admin-add" onClick={() => setAdding(adding === null ? "" : null)}>{adding === null ? "+ Add" : "Close"}</button>}>
      {adding !== null && (
        <div className="admin-new">
          <form className="admin-inline" onSubmit={(e) => e.preventDefault()}>
            <input autoFocus placeholder="Sponsor's Stellar address: G…" value={adding} onChange={(e) => setAdding(e.target.value.trim())} />
          </form>
          {/^G[A-Z2-7]{55}$/.test(adding) && <SponsorForm address={adding} initial={s.sponsors.find((x) => x.address === adding)?.override ?? null} name={s.sponsors.find((x) => x.address === adding)?.name ?? ""} busy={busy} act={act} />}
        </div>
      )}
      <p className="muted small">Change how a sponsor appears on its bounties: name, website, logo and the verified badge. &ldquo;Reset&rdquo; goes back to what the sponsor wrote and to stellar.toml (SEP-1) for the badge.</p>
      <ul className="admin-list">
        {s.sponsors.map((x) => (
          <li key={x.address}>
            <div className="admin-li-top">
              <div><Link href={`/u/${x.address}`}>{x.name}</Link>{x.verified && <span className="admin-tag">verified</span>}{x.override && <span className="admin-tag">edited</span>}<small>{short(x.address)} · {x.bounties} bounties · {usd(x.funded)} USDC</small></div>
              <div className="admin-actions">
                <button className="btn btn-line btn-sm" onClick={() => setOpen(open === x.address ? null : x.address)}>{open === x.address ? "Close" : "Edit"}</button>
                {x.override && <Del k={`rs${x.address}`} busy={busy} label="Reset" run={() => act(`rs${x.address}`, { op: "sponsor", address: x.address, sponsor: {} })} />}
              </div>
            </div>
            {open === x.address && <SponsorForm address={x.address} initial={x.override} name={x.name} busy={busy} act={act} />}
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function SponsorForm({ address, initial, name, busy, act }: { address: string; initial: S["sponsors"][number]["override"]; name: string; busy: string | null; act: Act }) {
  const [f, setF] = useState({ name: initial?.name ?? name, url: initial?.url ?? "", logo: initial?.logo ?? "", verified: initial?.verified === undefined ? "auto" : initial.verified ? "yes" : "no" });
  const save = (e: FormEvent) => {
    e.preventDefault();
    act(`es${address}`, { op: "sponsor", address, sponsor: { name: f.name, url: f.url, logo: f.logo, ...(f.verified === "auto" ? {} : { verified: f.verified === "yes" }) } });
  };
  return (
    <form className="admin-form admin-subform" onSubmit={save}>
      <div className="admin-row">
        <label>Name<input maxLength={40} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Website<input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://" /></label>
      </div>
      <div className="admin-row">
        <label>Logo address<input value={f.logo} onChange={(e) => setF({ ...f, logo: e.target.value })} placeholder="https://…/logo.svg" /></label>
        <label>Verified badge<select value={f.verified} onChange={(e) => setF({ ...f, verified: e.target.value })}><option value="auto">From stellar.toml</option><option value="yes">Always show</option><option value="no">Never show</option></select></label>
      </div>
      <button className="btn btn-gold btn-sm" disabled={!!busy}>{busy === `es${address}` ? "Saving…" : "Save sponsor"}</button>
    </form>
  );
}

type Program = S["programs"][number];
function GrantsTab({ s, busy, act }: P) {
  const [open, setOpen] = useState<string | null>(null);
  const name = (slug: string) => s.programs.find((p) => p.slug === slug)?.title ?? slug;
  return (
    <div className="admin-grid">
      <Panel title="Programs" side={<button className="btn btn-gold btn-sm admin-add" onClick={() => setOpen(open === "+" ? null : "+")}>{open === "+" ? "Close" : "+ Add"}</button>}>
        {open === "+" && <ProgramForm busy={busy} act={act} done={() => setOpen(null)} />}
        <ul className="admin-list">
          {s.programs.map((p) => (
            <li key={p.slug}>
              <div className="admin-li-top">
                <div><Link href="/grants">{p.title}</Link><small>{p.max} · {p.due} · {p.open ? "open" : "not open yet"}</small></div>
                <div className="admin-actions">
                  <button className="btn btn-line btn-sm" onClick={() => setOpen(open === p.slug ? null : p.slug)}>{open === p.slug ? "Close" : "Edit"}</button>
                  <Del k={`dg${p.slug}`} busy={busy} run={() => act(`dg${p.slug}`, { op: "deleteProgram", slug: p.slug })} />
                </div>
              </div>
              {open === p.slug && <ProgramForm initial={p} busy={busy} act={act} done={() => setOpen(null)} />}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Applications" side={<Link className="inline-link small" href="/grants/review">Pay milestones ↗</Link>}>
        {!s.applications.length && <p className="muted">No applications yet.</p>}
        <ul className="admin-list">
          {s.applications.map((a) => (
            <li key={a.id}>
              <div className="admin-li-top">
                <div><b>{a.project}</b><small>{name(a.program)} · <Link href={`/u/${a.applicant}`}>{short(a.applicant)}</Link> · {day(a.at)}{(a.paid ?? []).length ? ` · ${(a.paid ?? []).length} milestones paid` : ""}</small></div>
                <div className="admin-actions">
                  <select aria-label="Status" value={a.status} disabled={!!busy} onChange={(e) => act(`as${a.id}`, { op: "application", id: a.id, status: e.target.value })}>
                    {APP_STATUS.map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}
                  </select>
                  {!(a.paid ?? []).length && <Del k={`da${a.id}`} busy={busy} run={() => act(`da${a.id}`, { op: "deleteApplication", id: a.id })} />}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

function ProgramForm({ initial, busy, act, done }: { initial?: Program; busy: string | null; act: Act; done: () => void }) {
  const [f, setF] = useState<Program>(initial ?? { slug: "", title: "", blurb: "", max: "1,000 USDC", due: "", open: true, image: "/grants/0.jpg", alt: "", tint: "#7cff97" });
  const k = `pg${initial?.slug ?? "+"}`;
  const save = async (e: FormEvent) => { e.preventDefault(); if (await act(k, { op: "saveProgram", original: initial?.slug, program: f })) done(); };
  return (
    <form className="admin-form admin-subform" onSubmit={save}>
      <div className="admin-row">
        <label>Title<input required maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label>Short name (in links)<input required pattern="[a-z0-9-]{2,30}" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value })} placeholder="builders" /></label>
      </div>
      <label>Who it is for<input required maxLength={200} value={f.blurb} onChange={(e) => setF({ ...f, blurb: e.target.value })} /></label>
      <div className="admin-row">
        <label>Up to<input required value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} placeholder="2,500 USDC" /></label>
        <label>Apply by<input value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} placeholder="31 Jan 2027" /></label>
        <label>Picture<select value={f.image} onChange={(e) => setF({ ...f, image: e.target.value })}>{[0, 1, 2, 3, 4].map((i) => <option key={i} value={`/grants/${i}.jpg`}>Picture {i + 1}</option>)}{!/^\/grants\/\d\.jpg$/.test(f.image) && <option value={f.image}>{f.image}</option>}</select></label>
        <label>Colour<input type="color" value={f.tint} onChange={(e) => setF({ ...f, tint: e.target.value })} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={f.open} onChange={(e) => setF({ ...f, open: e.target.checked })} /> Taking applications</label>
      <div className="admin-actions start"><button className="btn btn-gold btn-sm" disabled={!!busy}>{busy === k ? "Saving…" : initial ? "Save program" : "Add program"}</button><button type="button" className="btn btn-ghost btn-sm" onClick={done}>Cancel</button></div>
    </form>
  );
}

function BountyForm({ busy, act }: { busy: string | null; act: Act }) {
  const [b, setB] = useState({ title: "", category: "content" as (typeof CATS)[number], prizes: "50, 25", days: 7, description: "", requirements: "", skills: "", agents: true, listed: true });
  const postBounty = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await act("bounty", { op: "bounty", bounty: {
      title: b.title, category: b.category, prizes: b.prizes.split(",").map((x) => Number(x.trim())).filter((x) => x > 0), days: Number(b.days), allowAgents: b.agents, unlisted: !b.listed,
      brief: { description: b.description, requirements: b.requirements.split("\n").map((x) => x.trim()).filter(Boolean), skills: b.skills.split(",").map((x) => x.trim()).filter(Boolean) },
    } });
    if (ok) setB({ ...b, title: "", description: "", requirements: "" });
  };
  return (
      <form className="admin-form admin-subform" onSubmit={postBounty}>
        <p className="muted small">Posted by the Lonca sponsor account; the prize is locked from Lonca&apos;s testnet funds.</p>
        <label>Title<input required minLength={8} maxLength={90} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} placeholder="Write a guide to Soroban storage TTL" /></label>
        <div className="admin-row">
          <label>Type<select value={b.category} onChange={(e) => setB({ ...b, category: e.target.value as (typeof CATS)[number] })}>{CATS.map((c, i) => <option key={c} value={c}>{KIND_LABEL[i]}</option>)}</select></label>
          <label>Prizes in USDC, 1st, 2nd…<input required value={b.prizes} onChange={(e) => setB({ ...b, prizes: e.target.value })} /></label>
          <label>Open for<select value={b.days} onChange={(e) => setB({ ...b, days: Number(e.target.value) })}>{[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
        </div>
        <label>What should people do?<textarea required minLength={20} rows={4} value={b.description} onChange={(e) => setB({ ...b, description: e.target.value })} /></label>
        <label>What to deliver (one per line)<textarea rows={3} value={b.requirements} onChange={(e) => setB({ ...b, requirements: e.target.value })} /></label>
        <label>Skills (comma separated)<input value={b.skills} onChange={(e) => setB({ ...b, skills: e.target.value })} placeholder="Writing, Soroban" /></label>
        <div className="admin-row">
          <label className="check"><input type="checkbox" checked={b.agents} onChange={(e) => setB({ ...b, agents: e.target.checked })} /> AI agents can enter</label>
          <label className="check"><input type="checkbox" checked={b.listed} onChange={(e) => setB({ ...b, listed: e.target.checked })} /> Show on the board</label>
        </div>
        <button className="btn btn-gold" disabled={!!busy}>{busy === "bounty" ? "Locking the prize…" : "Lock prize and publish"}</button>
      </form>
  );
}

function Create({ busy, act }: { busy: string | null; act: Act }) {
  return (
    <div className="admin-create">
      <p className="muted small">These post from the Lonca sponsor account, which is verified through loncaapp.live. A bounty&apos;s prize is locked in escrow from Lonca&apos;s own testnet funds; if Lonca is short on USDC, it swaps XLM for it first.</p>
      <section className="block"><h2>New bounty</h2><BountyForm busy={busy} act={act} /></section>
      <section className="block"><h2>New Forum post</h2><ThreadForm busy={busy} k="post" label="Post to the Forum" submit={(thread) => act("post", { op: "post", thread })} /></section>
      <section className="block"><h2>New Forum project</h2><ProjectForm busy={busy} k="project" label="Add the project" withTasks submit={(project) => act("project", { op: "addProject", project })} /></section>
    </div>
  );
}

function Login({ onIn }: { onIn: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await api("/api/admin/login", { username, password }); onIn(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };
  return (
    <form className="block admin-form admin-login" onSubmit={submit}>
      <h2>Sign in</h2>
      <label>Username<input autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} /></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="btn btn-gold" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}
