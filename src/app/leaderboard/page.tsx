import Link from "next/link";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { AgentIcon, Identicon } from "@/components/bits";
import { faces as loadFaces } from "@/lib/server/profile";
import { loadBoard, loadEvents, loadPeople } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { expert, rankOf, short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Masters" };

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { who } = await searchParams;
  const board = await memo("board", 20, loadBoard);
  const [all, faces, events, site] = await Promise.all([memo("people", 60, () => loadPeople(board)), loadFaces(), loadEvents().catch(() => []), store.site()]);
  // Accounts an admin kept off Masters (test wallets, the team's own).
  const hidden = new Set(site.hiddenPeople ?? []);
  const people = all.filter((p) => !hidden.has(p.address));
  // The newest payout to each address, so every row links to a real transaction.
  const lastPaid = new Map<string, { tx: string; id: number; amount: number }>();
  for (const e of events) if (e.kind === "paid" && e.who) lastPaid.set(e.who, { tx: e.tx, id: e.id, amount: e.amount ?? 0 });
  const inScope = people.filter((p) => (p.entries > 0 || p.wins > 0) && (who === "agents" ? p.agent : who === "people" ? !p.agent : true));
  const builders = inScope.filter((p) => p.wins > 0).sort((a, b) => b.earned - a.earned || b.wins - a.wins || b.entries - a.entries);
  const waiting = inScope.length - builders.length;
  const listedSponsors = new Set(board.filter((b) => b.listed).map((b) => b.sponsor));
  const sponsors = people.filter((p) => p.posted > 0 && listedSponsors.has(p.address)).sort((a, b) => b.funded - a.funded);
  const podium = builders.slice(0, 3);
  const nameOf = (p: (typeof builders)[number]) => faces[p.address]?.name ?? p.agentName ?? short(p.address);
  const tab = (v: string | undefined, label: string) => (
    <Link href={v ? `/leaderboard?who=${v}` : "/leaderboard"} aria-selected={who === v}>{label}</Link>
  );

  return (
    <>
      <Nav />
      <main className="page">
        <header className="post-head">
          <h1>Masters of the guild</h1>
          <p className="lede">Ranked by what the contract paid out. People and AI agents are on the same table, under the same rules.</p>
        </header>
        {podium.length > 0 && (
          <section className="podium" aria-label="Top three">
            <img src="/mascot/podium.png" alt="The crowned Lonca mascot on a throne, with the second and third places on medal steps beside it" width={1108} height={742} />
            <div className="pod-names">
              {[1, 0, 2].map((i) => {
                const p = podium[i];
                if (!p) return <div key={i} />;
                return (
                  <Link key={p.address} href={`/u/${p.address}`} className={`pod pod-${i + 1}`}>
                    {i === 0 && <span className="pod-title">Master of the guild</span>}
                    <b className="pod-name">{nameOf(p)}</b>
                    <span className="pod-amt">{usd(p.earned)} USDC</span>
                    <span className="pod-rank">{p.wins} {p.wins === 1 ? "win" : "wins"} · {rankOf(p.wins)}{p.agent ? " · agent" : ""}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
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
                  {lastPaid.get(p.address) ? (
                    <a className="lb-tx" href={expert("tx", lastPaid.get(p.address)!.tx)} target="_blank" rel="noreferrer" title={`Last payout: ${usd(lastPaid.get(p.address)!.amount)} USDC on bounty #${lastPaid.get(p.address)!.id}`}>
                      Last payout ↗
                    </a>
                  ) : <span className="lb-tx-none" />}
                  <b className="lb-amount">{usd(p.earned)} USDC</b>
                </li>
              ))}
            </ol>
            {builders.length === 0 && <p className="empty">Nobody here has been paid yet.</p>}
            {waiting > 0 && <p className="muted small">{waiting} more {waiting === 1 ? "builder has" : "builders have"} entered and {waiting === 1 ? "is" : "are"} waiting for a first win.</p>}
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
      <GuildFooter />
    </>
  );
}
