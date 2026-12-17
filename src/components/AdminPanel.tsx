"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "./wallet";
import { GhostRows } from "./Ghost";
import { KIND_LABEL } from "@/lib/format";
import { FORUM_TAGS } from "@/lib/forum";
import type { AdminView } from "@/lib/server/admin";

type State = ({ admin: true } & AdminView) | { admin: false };
type Tab = "overview" | "users" | "bounties" | "forum" | "create";
const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" }, { id: "users", label: "Users" }, { id: "bounties", label: "Bounties" },
  { id: "forum", label: "Forum" }, { id: "create", label: "Post as Lonca" },
];
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const usd = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const day = (s: number) => new Date(s * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const STATE: Record<string, string> = { open: "Open", judging: "Judging", awarded: "Paid", settled: "Settled" };
const CATS = ["content", "design", "code", "bug"] as const;

/** The team's desk, behind the admin username and password. */
export function AdminPanel() {
  const [state, setState] = useState<State | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [q, setQ] = useState("");

  const load = useCallback(function load() {
    api<State>("/api/admin").then((s) => { setState(s); setNote(null); }).catch((e) => { setNote({ ok: false, text: e instanceof Error ? e.message : String(e) }); setTimeout(load, 4000); });
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    const fromHash = () => { const h = window.location.hash.slice(1); if (TABS.some((x) => x.id === h)) setTab(h as Tab); };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, []);

  const act = async (key: string, action: Record<string, unknown>) => {
    setBusy(key); setNote(null);
    try {
      const r = await api<{ message: string }>("/api/admin", { action });
      setNote({ ok: true, text: r.message }); load(); return true;
    } catch (e) { setNote({ ok: false, text: e instanceof Error ? e.message : String(e) }); return false; }
    finally { setBusy(null); }
  };
  const signOut = async () => { await fetch("/api/admin/login", { method: "DELETE" }); setState({ admin: false }); };

  const users = useMemo(() => {
    if (!state?.admin) return [];
    const s = q.trim().toLowerCase();
    return s ? state.users.filter((u) => [u.address, u.name ?? "", u.github ?? ""].some((x) => x.toLowerCase().includes(s))) : state.users;
  }, [state, q]);

  if (!state) return <>{note && <p className="form-error" role="status">{note.text}</p>}<GhostRows n={4} /></>;
  if (!state.admin) return <Login onIn={load} />;

  const t = state.totals;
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

      {tab === "overview" && (
        <>
          <dl className="app-stats admin-stats">
            <div><dt>Bounties</dt><dd>{t.bounties}<small> · {t.listed} on board</small></dd></div>
            <div><dt>Open now</dt><dd>{t.open}</dd></div>
            <div><dt>USDC locked</dt><dd>{usd(t.locked)}</dd></div>
            <div><dt>Entries</dt><dd>{t.entries}</dd></div>
            <div><dt>Users</dt><dd>{state.users.length}<small> · {t.people} profiles</small></dd></div>
            <div><dt>Forum</dt><dd>{t.threads}<small> posts · {t.projects} projects</small></dd></div>
            <div><dt>Waiting on you</dt><dd>{t.disputes + t.grants}<small> · {t.disputes} appeals · {t.grants} grants</small></dd></div>
            <div><dt>Support checks</dt><dd>{t.pendingClaims}</dd></div>
          </dl>
          <div className="admin-grid">
            <section className="block">
              <h2>System</h2>
              <ul className="admin-checks">
                {state.checks.map((c) => (
                  <li key={c.name} className={c.ok ? (c.warn ? "warn" : "ok") : "bad"}>
                    <b>{c.name}</b><span>{c.detail}</span><small>{c.ms} ms</small>
                  </li>
                ))}
              </ul>
              <p className="muted small">Grants have their own desk: <Link className="inline-link" href="/grants/review">review grants</Link>.</p>
            </section>
            <section className="block">
              <h2>Latest on chain</h2>
              <ul className="admin-feed">
                {state.activity.map((a) => (
                  <li key={a.tx + a.kind + (a.who ?? "")}>
                    <span className={`af-kind af-${a.kind}`}>{a.kind}</span>
                    <Link href={`/b/${a.id}`}>#{a.id}</Link>
                    {a.who && <Link className="muted" href={`/u/${a.who}`}>{short(a.who)}</Link>}
                    {a.amount ? <b>{usd(a.amount)} USDC</b> : <span />}
                    <a className="muted small" href={`https://stellar.expert/explorer/testnet/tx/${a.tx}`} target="_blank" rel="noreferrer">tx ↗</a>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}

      {tab === "users" && (
        <section className="block">
          <input className="admin-search" type="search" placeholder="Search by name, address or GitHub" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
          <div className="table-wrap">
            <table className="sponsor-table admin-table">
              <thead><tr><th>User</th><th>GitHub</th><th>Won</th><th>Wins</th><th>Entries</th><th>Posted</th><th>Funded</th><th>Profile</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.address}>
                    <td><Link href={`/u/${u.address}`}>{u.name ?? short(u.address)}</Link>{u.agent && <span className="admin-tag">agent</span>}{u.address === state.lonca && <span className="admin-tag">Lonca</span>}{u.name && <small className="mono">{short(u.address)}</small>}</td>
                    <td>{u.github ? <a className="inline-link" href={`https://github.com/${u.github}`} target="_blank" rel="noreferrer">{u.github}</a> : <span className="muted">—</span>}</td>
                    <td>{usd(u.earned)}</td><td>{u.wins}</td><td>{u.entries}</td><td>{u.posted}</td><td>{usd(u.funded)}</td>
                    <td className="muted">{u.updated ? new Date(u.updated).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!users.length && <p className="muted">No one matches that.</p>}
        </section>
      )}

      {tab === "bounties" && (
        <section className="block">
          <p className="muted small">Taking a bounty off the board hides it from lists and search. Its prize stays locked in escrow and its link keeps working. &ldquo;Pay owed&rdquo; asks the keeper to pay every entry the contract says is owed on a closed bounty.</p>
          <div className="table-wrap">
            <table className="sponsor-table admin-table">
              <thead><tr><th>Bounty</th><th>Type</th><th>Prize</th><th>Entries</th><th>State</th><th>Ends</th><th /></tr></thead>
              <tbody>
                {state.bounties.map((b) => (
                  <tr key={b.id} className={b.listed ? undefined : "off"}>
                    <td><Link href={`/b/${b.id}`}>#{b.id} {b.title}</Link><small>{b.sponsorName}{!b.listed && " · off the board"}{b.disputes > 0 && ` · ${b.disputes} appeal${b.disputes > 1 ? "s" : ""}`}</small></td>
                    <td>{KIND_LABEL[b.kind]}</td><td>{usd(b.total)}</td><td>{b.entries}{b.agents > 0 && <small> · {b.agents} AI</small>}</td>
                    <td><span className={`admin-state st-${b.status}`}>{STATE[b.status]}</span></td><td>{day(b.deadline)}</td>
                    <td className="admin-actions">
                      {b.brief && <button className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(`list${b.id}`, { op: "list", id: b.id, listed: !b.listed })}>{busy === `list${b.id}` ? "Saving…" : b.listed ? "Take off board" : "Put on board"}</button>}
                      {b.status !== "open" && <button className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => act(`pay${b.id}`, { op: "payout", id: b.id })}>{busy === `pay${b.id}` ? "Paying…" : "Pay owed"}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "forum" && (
        <div className="admin-grid">
          <section className="block">
            <h2>Posts</h2>
            <ul className="admin-list">
              {state.threads.map((x) => (
                <li key={x.id} className={x.hidden ? "off" : undefined}>
                  <div><Link href={`/forum/${x.id}`}>{x.title}</Link><small>{short(x.author)} · {x.replies} replies · {day(x.at)}{x.sample && " · sample"}{x.hidden && " · hidden"}</small></div>
                  <button className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(`t${x.id}`, { op: "thread", id: x.id, hidden: !x.hidden })}>{busy === `t${x.id}` ? "Saving…" : x.hidden ? "Restore" : "Hide"}</button>
                </li>
              ))}
            </ul>
          </section>
          <section className="block">
            <h2>Projects</h2>
            <ul className="admin-list">
              {state.projects.map((x) => (
                <li key={x.id} className={x.hidden ? "off" : undefined}>
                  <div><Link href={`/forum/p/${x.id}`}>{x.name}</Link><small>{short(x.owner)} · {x.backers} backers · {day(x.createdAt)}{x.sample && " · sample"}{x.hidden && " · hidden"}</small></div>
                  <button className="btn btn-line btn-sm" disabled={!!busy} onClick={() => act(`p${x.id}`, { op: "project", id: x.id, hidden: !x.hidden })}>{busy === `p${x.id}` ? "Saving…" : x.hidden ? "Restore" : "Hide"}</button>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {tab === "create" && <Create busy={busy} act={act} />}
    </div>
  );
}

function Create({ busy, act }: { busy: string | null; act: (key: string, action: Record<string, unknown>) => Promise<boolean> }) {
  const [b, setB] = useState({ title: "", category: "content" as (typeof CATS)[number], prizes: "50, 25", days: 7, description: "", requirements: "", skills: "", agents: true, listed: true });
  const [p, setP] = useState({ title: "", body: "", tag: "feedback", link: "" });
  const [pr, setPr] = useState({ name: "", blurb: "", kind: 2, link: "", taskUrl: "" });

  const postBounty = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await act("bounty", { op: "bounty", bounty: {
      title: b.title, category: b.category, prizes: b.prizes.split(",").map((x) => Number(x.trim())).filter((x) => x > 0), days: Number(b.days), allowAgents: b.agents, unlisted: !b.listed,
      brief: { description: b.description, requirements: b.requirements.split("\n").map((x) => x.trim()).filter(Boolean), skills: b.skills.split(",").map((x) => x.trim()).filter(Boolean) },
    } });
    if (ok) setB({ ...b, title: "", description: "", requirements: "" });
  };
  const post = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await act("post", { op: "post", thread: { title: p.title, body: p.body, tag: p.tag, link: p.link || undefined } })) setP({ ...p, title: "", body: "", link: "" });
  };
  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await act("project", { op: "addProject", project: { name: pr.name, blurb: pr.blurb, kind: pr.kind, links: pr.link ? [pr.link] : [], tasks: [{ kind: "try", url: pr.taskUrl || pr.link }, { kind: "feedback" }] } })) setPr({ ...pr, name: "", blurb: "" });
  };

  return (
    <div className="admin-create">
      <p className="muted small">These post from the Lonca sponsor account, which is verified through loncaapp.live. A bounty&apos;s prize is locked in escrow from Lonca&apos;s own testnet funds; if Lonca is short on USDC, it swaps XLM for it first.</p>
      <form className="block admin-form" onSubmit={postBounty}>
        <h2>New bounty</h2>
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

      <form className="block admin-form" onSubmit={post}>
        <h2>New Forum post</h2>
        <label>Title<input required minLength={8} maxLength={100} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></label>
        <label>Kind of help<select value={p.tag} onChange={(e) => setP({ ...p, tag: e.target.value })}>{FORUM_TAGS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
        <label>Post<textarea required minLength={30} rows={5} value={p.body} onChange={(e) => setP({ ...p, body: e.target.value })} /></label>
        <label>Link (optional)<input type="url" value={p.link} onChange={(e) => setP({ ...p, link: e.target.value })} placeholder="https://" /></label>
        <button className="btn btn-gold" disabled={!!busy}>{busy === "post" ? "Posting…" : "Post to the Forum"}</button>
      </form>

      <form className="block admin-form" onSubmit={addProject}>
        <h2>New Forum project</h2>
        <label>Name<input required minLength={2} maxLength={60} value={pr.name} onChange={(e) => setPr({ ...pr, name: e.target.value })} /></label>
        <label>One sentence on what it does<input required minLength={10} maxLength={240} value={pr.blurb} onChange={(e) => setPr({ ...pr, blurb: e.target.value })} /></label>
        <div className="admin-row">
          <label>Branch<select value={pr.kind} onChange={(e) => setPr({ ...pr, kind: Number(e.target.value) })}>{KIND_LABEL.map((k, i) => <option key={k} value={i}>{k}</option>)}</select></label>
          <label>Website<input type="url" required value={pr.link} onChange={(e) => setPr({ ...pr, link: e.target.value })} placeholder="https://" /></label>
        </div>
        <p className="muted small">It starts with two support tasks: try it on testnet (the website) and write feedback.</p>
        <button className="btn btn-gold" disabled={!!busy}>{busy === "project" ? "Adding…" : "Add the project"}</button>
      </form>
    </div>
  );
}

function Login({ onIn }: { onIn: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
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
