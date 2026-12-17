"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, useWallet } from "./wallet";
import { Identicon } from "./bits";
import { Share } from "./Live";
import { socialOf } from "./Bazaar";
import { BRANCH, SLUG, Spark, TaskRow, rich, short, type Faces, type View } from "./SquareBoard";
import { useT } from "./LangProvider";

/** One Bazaar project: who made it, where to find it, and the tasks that earn points for backing it. */
export function ProjectPage({ id, initial, faces }: { id: string; initial: View; faces: Faces }) {
  const w = useWallet();
  const { t, f } = useT();
  const [view, setView] = useState<View>(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const reload = useCallback(async () => {
    setView(await api<View>(`/api/square${w.address ? `?address=${w.address}` : ""}`));
  }, [w.address]);
  useEffect(() => { reload().catch(() => {}); }, [reload]);

  const p = view.projects.find((x) => x.id === id);
  if (!p) return <main className="pp"><p className="muted">{t("This project was removed.")}</p></main>;

  const me = view.me;
  const self = p.owner === w.address;
  const now = Date.now() / 1000;
  const open = p.tasks.filter((x) => x.mine === "open");
  const pts = open.reduce((a, x) => a + x.points, 0);
  const owner = faces[p.owner]?.name ?? short(p.owner);
  const site = p.links[0];

  async function claim(task: string, note: string) {
    if (!w.address) return w.openSignIn();
    setBusy(`c${task}`); setMsg(null);
    try {
      await w.signedPost("/api/square", { op: "claim", claim: { project: p!.id, task, note } });
      await reload();
      setMsg({ tone: "ok", text: t("Recorded. Points show once the task is checked.") });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally { setBusy(null); }
  }

  return (
    <main className="pp">
      <Link className="back" href="/forum">← {t("Bazaar")}</Link>

      <header className={`pp-head pp-${SLUG[p.kind]}`}>
        <span className={`pp-mono sq-mono dal-${SLUG[p.kind]}`}>{p.name.slice(0, 1).toUpperCase()}</span>
        <div className="pp-title">
          <Link className="pp-owner" href={`/u/${p.owner}`}><Identicon address={p.owner} size={20} src={faces[p.owner]?.avatar} /> {owner}</Link>
          <h1>{p.name}</h1>
          {p.sample && <span className="sample-tag" title={t("Made-up project to show how the bazaar works; its links are not real.")}>{t("Example")}</span>}
          <p>{p.blurb}</p>
          <div className="pp-chips">
            <span className={`dal-chip dal-${SLUG[p.kind]}`}>{t(BRANCH[p.kind])}</span>
            {(p.featuredUntil ?? 0) > now && <span className="pp-chip">{t("In the bazaar")}</span>}
            {(p.boostedUntil ?? 0) > now && <span className="pp-chip"><Spark size={11} /> {t("Boosted")}</span>}
            <span className="pp-chip">{t("Listed {time}", { time: f.relative(p.createdAt) })}</span>
          </div>
        </div>
        <div className="pp-actions">
          {site && <a className="btn btn-gold btn-sm" href={site} target="_blank" rel="noreferrer noopener">{t("Visit {host}", { host: socialOf(site).host })} ↗</a>}
          <Share title={p.name} text={t("Back {name} on Lonca: {blurb}", { name: p.name, blurb: p.blurb })} />
        </div>
      </header>

      <dl className="pp-stats">
        <div><dt>{t("Backers")}</dt><dd>{p.backers.length}</dd></div>
        <div><dt>{t("Support tasks")}</dt><dd>{p.tasks.length}</dd></div>
        <div><dt>{t("Points open for you")}</dt><dd><Spark size={14} /> {self ? "–" : pts}</dd></div>
        <div><dt>{t("Done by you")}</dt><dd>{p.tasks.filter((x) => x.mine === "done").length}/{p.tasks.length}</dd></div>
      </dl>

      <div className="pp-grid">
        <section className="tile pp-main">
          <div className="tile-head"><h2>{self ? t("Your support tasks") : t("Ways to back {name}", { name: p.name })}</h2></div>
          {self && <p className="muted small">{rich(t("This is your project. Approve or reject backers on the {bazaar} page."), { bazaar: <Link href="/forum">{t("Bazaar")}</Link> })}</p>}
          <ul className="sq-tasks">
            {p.tasks.map((x) => <TaskRow key={x.id} task={x} self={self} me={me} busy={busy === `c${x.id}`} claim={(note) => claim(x.id, note)} />)}
          </ul>
          {msg && <p className={`sq-msg sq-${msg.tone}`} role="status">{msg.text}</p>}
          {p.links.length > 0 && (
            <>
              <h3 className="pp-sub">{t("Where to find {name}", { name: p.name })}</h3>
              <div className="sq-links">{p.links.map((l) => { const so = socialOf(l); return <a key={l} href={l} target="_blank" rel="noreferrer noopener"><b>{t(so.label)}</b> {so.host} <span aria-hidden>↗</span><span className="sr"> {t("(opens {url})", { url: l })}</span></a>; })}</div>
            </>
          )}
        </section>

        <aside className="pp-side">
          <div className="mascot-card">
            <span className="mascot-card-tile" aria-hidden><img src="/mascot/still.png" alt="" width={58} height={90} /></span>
            <div>
              <b>{t("Back builders, earn points")}</b>
              <p>{t("Every task you finish here earns points. Spend them on a bazaar stall for your own project.")}</p>
              {me ? <span className="mascot-card-pts"><Spark size={13} /> {t("{n} points to spend", { n: me.available })}</span>
                : <button type="button" className="btn btn-ink btn-sm" onClick={() => w.openSignIn()}>{t("Sign in to collect points")}</button>}
            </div>
          </div>
          <div className="tile pp-backers">
            <div className="tile-head"><h2>{t("Backers")}</h2><span className="muted small">{p.backers.length}</span></div>
            {p.backers.length ? (
              <ul>{p.backers.slice(0, 12).map((a) => <li key={a}><Link href={`/u/${a}`}><Identicon address={a} size={28} src={faces[a]?.avatar} /> {faces[a]?.name ?? short(a)}</Link></li>)}</ul>
            ) : <p className="muted small">{t("Nobody has backed {name} yet. Be the first.", { name: p.name })}</p>}
          </div>
        </aside>
      </div>
    </main>
  );
}
