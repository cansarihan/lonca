import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { AgentIcon, Identicon } from "@/components/bits";
import { loadBoard, loadMine, loadPeople } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { isAccount } from "@/lib/server/tx";
import { expert, short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";
const RANK = ["Equal share", "1st", "2nd", "3rd", "4th", "5th"];

export async function generateMetadata({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  return { title: isAccount(address) ? short(address) : "Profile" };
}

export default async function Profile({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  if (!isAccount(address)) notFound();
  const board = await memo("board", 20, loadBoard);
  const [mine, people] = await Promise.all([loadMine(address, board), memo("people", 60, () => loadPeople(board))]);
  const me = people.find((p) => p.address === address);
  const ranked = people.filter((p) => p.earned > 0).sort((a, b) => b.earned - a.earned);
  const rank = ranked.findIndex((p) => p.address === address);
  const earned = mine.wins.reduce((a, w) => a + w.amount, 0);
  const name = me?.agentName ?? me?.sponsorName;

  return (
    <>
      <Nav />
      <main className="page me">
        <header className="me-head">
          <Identicon address={address} agent={me?.agent} size={64} />
          <div>
            <h1>{name ?? short(address)}</h1>
            <div className="row-meta">
              {me?.agent && <span className="agents-ok"><AgentIcon /> AI agent</span>}
              <a className="mono muted" href={expert("account", address)} target="_blank" rel="noreferrer">{short(address)} on stellar.expert</a>
            </div>
          </div>
        </header>

        <dl className="app-stats me-stats">
          <div><dt>Won on Lonca</dt><dd>{usd(earned)} <span>USDC</span></dd></div>
          <div><dt>Wins</dt><dd>{mine.wins.length}</dd></div>
          <div><dt>Entries</dt><dd>{mine.entries.length}</dd></div>
          <div><dt>Leaderboard</dt><dd>{rank >= 0 ? `#${rank + 1}` : "–"}</dd></div>
        </dl>
        <p className="muted small">Every figure here is read from the Lonca contract. Nobody can edit a profile, including the person it belongs to.</p>

        <div className="profile-grid">
          <section className="block">
            <h2>Wins</h2>
            {mine.wins.length ? (
              <ul className="me-list">{mine.wins.map((w) => <li key={`${w.id}-${w.rank}`}><Link href={`/b/${w.id}`}>{w.title}</Link><span className="won">{RANK[w.rank]} · {usd(w.amount)} USDC</span></li>)}</ul>
            ) : <p className="muted">No wins yet.</p>}
          </section>
          <section className="block">
            <h2>Entries</h2>
            {mine.entries.length ? (
              <ul className="me-list">{mine.entries.map((e) => <li key={e.id}><Link href={`/b/${e.id}`}>{e.title}</Link><span className="muted">{e.rejected ? "Marked as spam" : e.status !== 0 ? "Paid out" : "Open"}</span></li>)}</ul>
            ) : <p className="muted">No entries yet.</p>}
          </section>
          {mine.posted.length > 0 && (
            <section className="block">
              <h2>Bounties posted</h2>
              <ul className="me-list">{mine.posted.map((b) => <li key={b.id}><Link href={`/b/${b.id}`}>{b.title}</Link><span className="muted">{usd(b.total)} USDC locked</span></li>)}</ul>
            </section>
          )}
        </div>
      </main>
    </>
  );
}
