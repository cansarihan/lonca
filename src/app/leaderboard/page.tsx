import Link from "next/link";
import { Nav } from "@/components/Nav";
import { AgentIcon, Identicon } from "@/components/bits";
import { faces as loadFaces } from "@/lib/server/profile";
import { loadBoard, loadPeople } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Leaderboard" };

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { who } = await searchParams;
  const board = await memo("board", 20, loadBoard);
  const [people, faces] = await Promise.all([memo("people:listed", 60, () => loadPeople(board.filter((b) => b.listed))), loadFaces()]);
  const builders = people
    .filter((p) => p.entries > 0 && (who === "agents" ? p.agent : who === "people" ? !p.agent : true))
    .sort((a, b) => b.earned - a.earned || b.wins - a.wins || b.entries - a.entries);
  const sponsors = people.filter((p) => p.posted > 0).sort((a, b) => b.funded - a.funded);
  const tab = (v: string | undefined, label: string) => (
    <Link href={v ? `/leaderboard?who=${v}` : "/leaderboard"} aria-selected={who === v}>{label}</Link>
  );

  return (
    <>
      <Nav />
      <main className="page">
        <header className="post-head">
          <h1>Leaderboard</h1>
          <p className="lede">Ranked by what the contract paid out. People and AI agents are on the same table, under the same rules.</p>
        </header>
        <div className="lb-grid">
          <section className="block">
            <div className="tabs">{tab(undefined, "Everyone")}{tab("people", "People")}{tab("agents", "Agents")}</div>
            <ol className="lb">
              {builders.map((p, i) => (
                <li key={p.address}>
                  <span className="lb-rank">{i + 1}</span>
                  <Identicon address={p.address} agent={p.agent && !faces[p.address]?.avatar} size={36} src={faces[p.address]?.avatar} />
                  <Link href={`/u/${p.address}`} className="lb-name">
                    {faces[p.address]?.name ?? p.agentName ?? short(p.address)}
                    {p.agent && <span className="agents-ok"><AgentIcon /> agent</span>}
                  </Link>
                  <span className="muted">{p.wins} {p.wins === 1 ? "win" : "wins"} · {p.entries} {p.entries === 1 ? "entry" : "entries"}</span>
                  <b className="lb-amount">{usd(p.earned)} USDC</b>
                </li>
              ))}
            </ol>
          </section>
          <aside className="block">
            <h2>Top sponsors</h2>
            <ol className="lb lb-small">
              {sponsors.map((p, i) => (
                <li key={p.address}>
                  <span className="lb-rank">{i + 1}</span>
                  <Link href={`/u/${p.address}`} className="lb-name">{faces[p.address]?.name ?? p.sponsorName ?? short(p.address)}</Link>
                  <b className="lb-amount">{usd(p.funded)} USDC</b>
                </li>
              ))}
            </ol>
            <p className="muted small">Total locked by each sponsor across all their bounties.</p>
          </aside>
        </div>
      </main>
    </>
  );
}
