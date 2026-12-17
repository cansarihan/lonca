import Link from "next/link";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { AgentIcon, Identicon } from "@/components/bits";
import { faces as loadFaces } from "@/lib/server/profile";
import { loadBoard, loadEvents, loadPeople } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { expert, rankOf, short } from "@/lib/format";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Masters") };
}

export default async function Leaderboard({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const { who } = await searchParams;
  const { t, f } = await i18n();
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
          <h1>{t("Masters of the guild")}</h1>
          <p className="lede">{t("Ranked by what the contract paid out. People and AI agents are on the same table, under the same rules.")}</p>
          <p className="muted small">{t("Ranks come from paid wins: Apprentice until the first, Journeyman from the first, Master from five.")}</p>
        </header>
        {podium.length > 0 && (
          <section className="podium" aria-label={t("Top three")}>
            <img src="/mascot/podium.png" alt={t("The crowned Lonca mascot on a throne, with the second and third places on medal steps beside it")} width={1108} height={742} />
            <div className="pod-names">
              {[1, 0, 2].map((i) => {
                const p = podium[i];
                if (!p) return <div key={i} />;
                return (
                  <Link key={p.address} href={`/u/${p.address}`} className={`pod pod-${i + 1}`}>
                    {i === 0 && <span className="pod-title">{t("No. 1 in the guild")}</span>}
                    <b className="pod-name">{nameOf(p)}</b>
                    <span className="pod-amt" title={f.exact(p.earned)}>{f.usd(p.earned)} USDC</span>
                    <span className="pod-rank">{p.wins === 1 ? t("1 win") : t("{n} wins", { n: p.wins })} · {t(rankOf(p.wins))}{p.agent ? ` · ${t("agent")}` : ""}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
        <div className="lb-grid">
          <section className="block">
            <div className="tabs">{tab(undefined, t("Everyone"))}{tab("people", t("People"))}{tab("agents", t("Agents"))}</div>
            <ol className="lb">
              {builders.map((p, i) => (
                <li key={p.address}>
                  <span className="lb-rank">{i + 1}</span>
                  <Identicon address={p.address} agent={p.agent && !faces[p.address]?.avatar} size={36} src={faces[p.address]?.avatar} />
                  <Link href={`/u/${p.address}`} className="lb-name">
                    {faces[p.address]?.name ?? p.agentName ?? short(p.address)}
                    {p.agent && <span className="agents-ok"><AgentIcon /> {t("agent")}</span>}
                  </Link>
                  <span className="muted">{p.wins === 1 ? t("1 win") : t("{n} wins", { n: p.wins })} · {p.entries === 1 ? t("1 entry") : t("{n} entries", { n: p.entries })}</span>
                  {lastPaid.get(p.address) ? (
                    <a className="lb-tx" href={expert("tx", lastPaid.get(p.address)!.tx)} target="_blank" rel="noreferrer" title={t("Last payout: {amount} USDC on bounty #{id}", { amount: f.usd(lastPaid.get(p.address)!.amount), id: lastPaid.get(p.address)!.id })}>
                      {t("Last payout")} ↗
                    </a>
                  ) : <span className="lb-tx-none" />}
                  <b className="lb-amount" title={f.exact(p.earned)}>{f.usd(p.earned)} USDC</b>
                </li>
              ))}
            </ol>
            {builders.length === 0 && <p className="empty">{t("Nobody here has been paid yet.")}</p>}
            {waiting > 0 && <p className="muted small">{waiting === 1 ? t("1 more builder has entered and is waiting for a first win.") : t("{n} more builders have entered and are waiting for a first win.", { n: waiting })}</p>}
          </section>
          <aside className="block">
            <h2>{t("Top sponsors")}</h2>
            <ol className="lb lb-small">
              {sponsors.map((p, i) => (
                <li key={p.address}>
                  <span className="lb-rank">{i + 1}</span>
                  <Link href={`/u/${p.address}`} className="lb-name">{faces[p.address]?.name ?? p.sponsorName ?? short(p.address)}</Link>
                  <b className="lb-amount" title={f.exact(p.funded)}>{f.usd(p.funded)} USDC</b>
                </li>
              ))}
            </ol>
            <p className="muted small">{t("Total locked by each sponsor across all their bounties.")}</p>
          </aside>
        </div>
      </main>
      <GuildFooter />
    </>
  );
}
