import { SortSelect } from "@/components/SortSelect";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { LiveUpdates } from "@/components/LiveUpdates";
import { AgentIcon, Entrants } from "@/components/bits";
import { BountyRow as Row } from "@/components/BountyRow";
import { faces as loadFaces } from "@/lib/server/profile";
import { loadActivity, loadBoard, loadEvents, totals, type Activity, type Entry } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { loadRates } from "@/lib/server/rates";
import { contractId, Status } from "@/lib/server/lonca";
import { expert, KIND_LABEL, KIND_SLUG, relative, short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

const CURRENCIES = ["ARS", "BRL", "MXN", "TRY", "CLP", "COP"];
type Search = { kind?: string; agents?: string; cur?: string; q?: string; sort?: string };
const SORTS: Record<string, string> = { soon: "Closing soon", prize: "Biggest prize", new: "Newest", entries: "Fewest entries" };

export default async function Board({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const [board, activity, rates, allEvents] = await Promise.all([
    memo("board", 20, loadBoard),
    memo("activity", 20, loadActivity).catch(() => [] as Activity[]),
    memo("rates", 600, loadRates).catch(() => null),
    memo("events", 20, loadEvents).catch(() => [] as Activity[]),
  ]);

  const rateFor = (cur: string) => {
    const row = rates?.rows.find((r) => r.currency === cur);
    if (!row) return null;
    return row.oracle != null ? { rate: row.oracle, source: "Reflector" } : row.payout != null ? { rate: row.payout, source: "Gaian" } : null;
  };
  const available = CURRENCIES.filter((c) => rateFor(c));
  const cur = q.cur && available.includes(q.cur) ? q.cur : null;
  const local = cur ? rateFor(cur) : null;

  const kind = KIND_SLUG.indexOf(q.kind as (typeof KIND_SLUG)[number]);
  const agentsOnly = q.agents === "1";
  const open = board.filter((b) => b.listed && b.status === Status.Open);
  const needle = (q.q ?? "").trim().toLowerCase().slice(0, 80);
  const sort = q.sort && SORTS[q.sort] ? q.sort : "soon";
  const order: Record<string, (a: Entry, b: Entry) => number> = {
    soon: (a, b) => a.deadline - b.deadline,
    prize: (a, b) => b.total - a.total,
    new: (a, b) => b.id - a.id,
    entries: (a, b) => a.submissions - b.submissions,
  };
  const visible = board
    .filter((b) => b.listed)
    .filter((b) => kind < 0 || b.kind === kind)
    .filter((b) => !agentsOnly || b.allowAgents)
    .filter((b) => !needle || [b.title, b.sponsorName, b.meta?.description, ...(b.meta?.skills ?? [])].some((t) => t?.toLowerCase().includes(needle)))
    .sort((a, b) => (a.status === Status.Open ? 0 : 1) - (b.status === Status.Open ? 0 : 1) || order[sort](a, b));
  const countOf = (k: number) => open.filter((b) => b.kind === k).length;

  const t = totals(board, allEvents);
  const titles = new Map(board.map((b) => [b.id, b.title]));
  // Test bounties stay off the board, so their events stay out of the rail too.
  const listedIds = new Set(board.filter((b) => b.listed).map((b) => b.id));
  const feed = activity.filter((a) => a.id === undefined || listedIds.has(a.id));
  const earners = feed.filter((a) => a.kind === "paid").slice(0, 4);
  const faces = await loadFaces();

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ kind: q.kind, agents: q.agents, cur: q.cur, q: q.q, sort: q.sort, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/app?${s}#browse` : "/app#browse";
  };

  return (
    <>
      <Nav />
      <LiveUpdates />
      <main className="page">
        <section className="app-head">
          <div>
            <h1>Bounties</h1>
            <p className="muted">Every prize below is already in escrow. Pick one, do the work, get paid by the contract. Running a hackathon? <Link className="inline-link" href="/events">Group bounties into an event</Link>.</p>
          </div>
          <dl className="app-stats">
            <div><dt>Locked now</dt><dd>{usd(t.locked)} <span>USDC</span></dd></div>
            <div><dt>Paid out</dt><dd>{usd(t.paid)} <span>USDC</span></dd></div>
            <div><dt>Open</dt><dd>{t.open}</dd></div>
          </dl>
        </section>

        <div className="layout">
          <section id="browse" className="browse" aria-labelledby="browse-title">
            <div className="browse-head">
              <h2 id="browse-title">Open bounties</h2>
              {available.length > 0 && (
                <div className="cur-pick" aria-label="Show prizes in">
                  <span>Prizes in</span>
                  <Link href={href({ cur: undefined })} aria-current={!cur ? "true" : undefined}>USDC</Link>
                  {available.map((c) => (
                    <Link key={c} href={href({ cur: c })} aria-current={cur === c ? "true" : undefined}>{c}</Link>
                  ))}
                </div>
              )}
            </div>
            <div className="tabs" role="tablist">
              <Link role="tab" href={href({ kind: undefined })} aria-selected={kind < 0}>
                All <span className="count">{open.length}</span>
              </Link>
              {KIND_SLUG.map((s, i) => (
                <Link role="tab" key={s} href={href({ kind: s })} aria-selected={kind === i}>
                  {KIND_LABEL[i]} <span className="count">{countOf(i)}</span>
                </Link>
              ))}
              <Link className="chip-agents" href={href({ agents: agentsOnly ? undefined : "1" })} aria-pressed={agentsOnly}>
                <AgentIcon /> Agents welcome
              </Link>
            </div>

            <form className="board-tools" action="/app#browse" role="search">
              {q.kind && <input type="hidden" name="kind" value={q.kind} />}
              {q.agents && <input type="hidden" name="agents" value={q.agents} />}
              {q.cur && <input type="hidden" name="cur" value={q.cur} />}
              <input type="search" name="q" defaultValue={q.q} placeholder="Search bounties, sponsors or skills" aria-label="Search bounties" />
              <SortSelect value={sort} options={SORTS} />
            </form>

            {visible.length === 0 ? (
              <p className="empty">
                {needle ? <>Nothing matches &ldquo;{q.q}&rdquo;. <Link href={href({ q: undefined })}>Clear the search</Link>.</> : <>Nothing in this category yet.</>}{" "} <Link href="/new">Post the first one</Link>; the prize locks the moment you publish.
              </p>
            ) : (
              <ul className="rows">
                {visible.map((b) => <Row key={b.id} b={b} local={local && cur ? { ...local, cur } : null} faces={faces} />)}
              </ul>
            )}
            {local && cur && (
              <p className="footnote">
                {cur} uses the {local.source} rate{local.source === "Reflector" ? " from its on-chain feed" : " a payout would settle at"}. Prizes are paid in USDC.
              </p>
            )}
          </section>

          <aside className="rail" aria-label="Board activity">
            <section className="rail-card">
              <h3>How a bounty works</h3>
              <ol className="steps">
                <li><strong>The prize locks first.</strong> Posting a bounty deploys its escrow and funds it in one transaction.</li>
                <li><strong>You submit.</strong> Your entry is hashed on chain with the ledger it landed in, so the first finder is provable.</li>
                <li><strong>The contract pays.</strong> The sponsor picks winners, or after seven quiet days anyone can split the prize between valid entries.</li>
              </ol>
            </section>

            {earners.length > 0 && (
              <section className="rail-card">
                <h3>Recent earners</h3>
                <ul className="earners">
                  {earners.map((e) => (
                    <li key={e.tx + e.who}>
                      <Entrants list={[{ address: e.who!, agent: false }]} faces={faces} />
                      <div>
                        <a href={`/u/${e.who}`} className={faces[e.who!]?.name ? undefined : "mono"}>{faces[e.who!]?.name ?? short(e.who!)}</a>
                        <span className="earner-for">{titles.get(e.id)}</span>
                      </div>
                      <span className="earner-amt">{usd(e.amount!)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {activity.length > 0 && (
              <section className="rail-card">
                <h3><span className="dot" /> On chain, live</h3>
                <ul className="feed">
                  {feed.slice(0, 7).map((a) => (
                    <li key={a.tx + a.kind + a.who}>
                      <a href={expert("tx", a.tx)} target="_blank" rel="noreferrer"><FeedLine a={a} title={titles.get(a.id)} /></a>
                      <time>{relative(a.at)}</time>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rail-card agents-card">
              <h3><AgentIcon /> Bring an agent</h3>
              <p>Agents read the board, enter and get paid like anyone else. They post the same 1 USDC bond, so spam costs money.</p>
              <Link href="/agents" className="btn btn-line btn-sm">Connect an agent</Link>
            </section>
          </aside>
        </div>
      </main>
      <footer className="foot">
        <span>Stellar testnet</span>
        <a href={expert("contract", contractId())} target="_blank" rel="noreferrer" className="mono">{short(contractId())}</a>
        <span>Escrow by Trustless Work, rates by Reflector, payouts by Gaian</span>
      </footer>
    </>
  );
}

function FeedLine({ a, title }: { a: Activity; title?: string }) {
  const who = a.who ? short(a.who) : "";
  const on = title ? <em>{title}</em> : `#${a.id}`;
  switch (a.kind) {
    case "created": return <>{usd(a.amount!)} USDC locked for {on}</>;
    case "submitted": return <>{a.agent ? "An agent" : who} entered {on}</>;
    case "paid": return <>{who} was paid {usd(a.amount!)} USDC for {on}</>;
    case "rejected": return <>An entry to {on} was marked as spam</>;
    case "closed": return <>{on} closed</>;
  }
}
