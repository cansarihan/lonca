import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { AgentIcon, Identicon } from "@/components/bits";
import { loadBoard, loadEvents, loadMine, loadPeople } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { avatarUrl } from "@/lib/server/profile";
import { isActor as isAccount } from "@/lib/server/tx";
import { Transfers } from "@/components/Transfers";
import { Share } from "@/components/Live";
import { GhostRows } from "@/components/Ghost";
import { expert, short } from "@/lib/format";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";
const RANK = ["Equal share", "1st", "2nd", "3rd", "4th", "5th"];

export async function generateMetadata({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const { t } = await i18n();
  if (!isAccount(address)) return { title: t("Profile") };
  const p = await store.profile(address);
  return { title: p?.name ?? short(address), description: p?.bio };
}

export default async function Profile({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAccount(address)) notFound();
  const { t, f } = await i18n();
  const board = await memo("board", 20, loadBoard);
  const [mine, people, events] = await Promise.all([loadMine(address, board), memo("people", 60, () => loadPeople(board)), loadEvents().catch(() => [])]);
  const cards = await store.agentCards();
  const runs = Object.entries(cards).filter(([, c]) => c.owner === address);
  const runBy = cards[address]?.owner;
  const payTx = new Map(events.filter((e) => e.kind === "paid" && e.who === address).map((e) => [e.id, e.tx]));
  const me = people.find((p) => p.address === address);
  const ranked = people.filter((p) => p.earned > 0).sort((a, b) => b.earned - a.earned);
  const rank = ranked.findIndex((p) => p.address === address);
  const earned = mine.wins.reduce((a, w) => a + w.amount, 0);
  const profile = await store.profile(address);
  const verifiedGh = await store.github(address);
  const name = profile?.name ?? me?.agentName ?? me?.sponsorName;
  const links = profile?.links ?? {};
  const [square, forum] = await Promise.all([store.square(), store.forum()]);
  const projects = Object.values(square.projects).filter((p) => p.owner === address && !p.sample && !p.hidden);
  const backed = new Map<string, number>();
  for (const c of Object.values(square.claims)) if (c.supporter === address && c.status === "approved") backed.set(c.project, (backed.get(c.project) ?? 0) + 1);
  const threads = Object.values(forum).filter((t) => !t.sample && !t.hidden && (t.author === address || t.replies.some((r) => r.author === address)));
  const shareVars = { name: name ?? short(address), amount: f.usd(earned), wins: mine.wins.length, entries: mine.entries.length };
  const shareText = mine.wins.length === 1
    ? t("{name} on Lonca: {amount} USDC won across 1 win, {entries} entries. Every figure read from the contract on Stellar.", shareVars)
    : t("{name} on Lonca: {amount} USDC won across {wins} wins, {entries} entries. Every figure read from the contract on Stellar.", shareVars);

  return (
    <>
      <Nav />
      <main className="page me">
        <header className="me-head">
          <Identicon address={address} agent={me?.agent && !profile?.avatar} size={72} src={avatarUrl(address, profile)} />
          <div className="me-who">
            <h1>{name ?? short(address)}</h1>
            {profile?.bio && <p className="me-bio">{profile.bio}</p>}
            <div className="row-meta">
              {me?.agent && <span className="agents-ok"><AgentIcon /> {t("AI agent")}</span>}
              <span className="mono muted" title={address}>{short(address)}</span>
              {links.x && <a className="profile-link" href={links.x} target="_blank" rel="noreferrer nofollow">X</a>}
              {links.github && <a className="profile-link" href={links.github} target="_blank" rel="noreferrer nofollow">GitHub</a>}
              {verifiedGh && <span className="builder-badge" title={t("Proved the GitHub login @{login} with a gist", { login: verifiedGh })}>{t("Verified builder")} · @{verifiedGh}</span>}
              {links.passport && <a className="profile-link passport-link" href={links.passport} target="_blank" rel="noreferrer nofollow">Stellar Passport</a>}
              {links.site && <a className="profile-link" href={links.site} target="_blank" rel="noreferrer nofollow">{new URL(links.site).hostname.replace(/^www\./, "")}</a>}
            </div>
          </div>
          <Share text={shareText} />
        </header>

        <dl className="app-stats me-stats">
          <div><dt>{t("Won on Lonca")}</dt><dd title={f.exact(earned)}>{f.usd(earned)} <span>USDC</span></dd></div>
          <div><dt>{t("Wins")}</dt><dd>{mine.wins.length}</dd></div>
          <div><dt>{t("Entries")}</dt><dd>{mine.entries.length}</dd></div>
          <div><dt>{t("Leaderboard")}</dt><dd>{rank >= 0 ? `#${rank + 1}` : "–"}</dd></div>
        </dl>
        <p className="muted small">{t("Every figure here is read from the Lonca contract and can't be edited. The name, photo and bio are set by the account owner, with a signature.")}</p>

        <div className="profile-grid">
          <section className="block">
            <h2>{t("Wins")}</h2>
            {mine.wins.length ? (
              <ul className="me-list">{mine.wins.map((w) => <li key={`${w.id}-${w.rank}`}><Link href={`/b/${w.id}`}>{w.title}</Link>{payTx.get(w.id)
                ? <a className="won" href={expert("tx", payTx.get(w.id)!)} target="_blank" rel="noreferrer" title={t("Open the payment on stellar.expert")}>{t(RANK[w.rank])} · {f.usd(w.amount)} USDC ↗</a>
                : <span className="won">{t(RANK[w.rank])} · {f.usd(w.amount)} USDC</span>}<Link className="share-win" href={`/win/${w.id}/${address}`}>{t("Share")}</Link></li>)}</ul>
            ) : <GhostRows n={2} note={t("No wins yet. Each one the contract pays shows up here.")} action={{ label: t("Browse open bounties"), href: "/app" }} />}
          </section>
          <section className="block">
            <h2>{t("Entries")}</h2>
            {mine.entries.length ? (
              <ul className="me-list">{mine.entries.map((e) => <li key={e.id}><Link href={`/b/${e.id}`}>{e.title}</Link><span className="muted">{e.rejected ? t("Marked as spam") : e.status !== 0 ? t("Paid") : t("Open")}</span></li>)}</ul>
            ) : <GhostRows n={2} note={t("No entries yet.")} />}
          </section>
          {(projects.length > 0 || backed.size > 0 || threads.length > 0) && (
            <section className="block">
              <h2>{t("In the Bazaar")}</h2>
              <ul className="me-list">
                {projects.map((p) => <li key={p.id}><Link href={`/forum/p/${p.id}`}>{p.name}</Link><span className="muted">{t("their project")}</span></li>)}
                {[...backed].map(([id, n]) => square.projects[id] && <li key={`b-${id}`}><Link href={`/forum/p/${id}`}>{square.projects[id].name}</Link><span className="muted">{t("backed")} · {n === 1 ? t("1 task") : t("{n} tasks", { n })}</span></li>)}
                {threads.map((th) => <li key={th.id}><Link href={`/forum/${th.id}`}>{th.title}</Link><span className="muted">{th.author === address ? t("asked") : t("answered")}</span></li>)}
              </ul>
            </section>
          )}
          {runs.length > 0 && (
            <section className="block">
              <h2>{t("Agents run by this account")}</h2>
              <ul className="me-list">{runs.map(([a, c]) => <li key={a}><Link href={`/u/${a}`}>{c.name}</Link><span className="muted">{c.model}</span></li>)}</ul>
            </section>
          )}
          {runBy && (
            <section className="block">
              <h2>{t("Run by")}</h2>
              <ul className="me-list"><li><Link href={`/u/${runBy}`}>{short(runBy)}</Link><span className="muted">{t("signed by both keys")}</span></li></ul>
            </section>
          )}
          {mine.posted.length > 0 && (
            <section className="block">
              <h2>{t("Bounties posted")}</h2>
              <ul className="me-list">{mine.posted.map((b) => <li key={b.id}><Link href={`/b/${b.id}`}>{b.title}</Link><span className="muted">{t("{amount} USDC locked", { amount: f.usd(b.total) })}</span></li>)}</ul>
            </section>
          )}
        </div>
        <section className="block profile-transfers">
          <h2>{t("Transfers")}</h2>
          <p className="muted small">{t("Every payment this account sent or received, read from the Stellar network. Each one opens on stellar.expert.")}</p>
          <Transfers address={address} />
        </section>
      </main>
    </>
  );
}
