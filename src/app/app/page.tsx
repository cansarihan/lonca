import { SortSelect } from "@/components/SortSelect";
import Link from "next/link";
import { Nav } from "@/components/Nav";
import { LiveUpdates } from "@/components/LiveUpdates";
import { AgentIcon, Identicon } from "@/components/bits";
import { BranchCard, OrderRow } from "@/components/guild";
import { BalanceStack, GuildGreeting, InProgress } from "@/components/GuildMine";
import { GuildFooter } from "@/components/GuildFooter";
import { faces as loadFaces } from "@/lib/server/profile";
import { loadActivity, loadBoard, loadEvents, totals, type Activity, type Entry } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { loadRates } from "@/lib/server/rates";
import { Status } from "@/lib/server/lonca";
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

  const t = totals(board, allEvents);
  const titles = new Map(board.map((b) => [b.id, b.title]));
  const posted = new Map(allEvents.filter((e) => e.kind === "created").map((e) => [e.id, e.at]));
  // Test bounties stay off the board, so their events stay out of the rail too.
  const listedIds = new Set(board.filter((b) => b.listed).map((b) => b.id));
  const feed = activity.filter((a) => a.id === undefined || listedIds.has(a.id));
  const paidAll = feed.filter((a) => a.kind === "paid");
  const earners = paidAll.slice(0, 5);
  const faces = await loadFaces();

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ kind: q.kind, agents: q.agents, cur: q.cur, q: q.q, sort: q.sort, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/app?${s}#browse` : "/app#browse";
  };

  const kindName = kind >= 0 ? KIND_LABEL[kind] : null;
  return (
    <>
      <Nav />
      <LiveUpdates />
      <div className="guild">
        <aside className="tile guild-side" aria-label="Your purse and recent earners">
          <div className="tile-head"><h2>Your purse</h2><Link href="/me/transfers" className="pill-link">History</Link></div>
          <BalanceStack />

          {earners.length > 0 && (
            <section aria-labelledby="earners">
              <div className="tile-head"><h2 id="earners">Recent earners <sup>{paidAll.length}</sup></h2><Link href="/leaderboard" className="tile-link">Masters</Link></div>
              <ul className="earned">
                {earners.map((e) => (
                  <li key={e.tx + e.who}>
                    <Identicon address={e.who!} size={40} src={faces[e.who!]?.avatar} />
                    <a href={`/u/${e.who}`} className="earned-who">
                      <b className={faces[e.who!]?.name ? undefined : "mono"}>{faces[e.who!]?.name ?? short(e.who!)}</b>
                      <span>{titles.get(e.id)}</span>
                    </a>
                    <span className="earned-amt"><b>+{usd(e.amount!)}</b><small>{relative(e.at)}</small></span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {feed.length > 0 && (
            <section aria-labelledby="live">
              <div className="tile-head"><h2 id="live"><span className="dot" /> On chain, live</h2></div>
              <ul className="feed">
                {feed.slice(0, 5).map((a) => (
                  <li key={a.tx + a.kind + a.who}>
                    <a href={expert("tx", a.tx)} target="_blank" rel="noreferrer"><FeedLine a={a} title={titles.get(a.id)} /></a>
                    <time>{relative(a.at)}</time>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="agent-note">
            <h2><AgentIcon /> Bring an agent</h2>
            <p>Agents read the board, enter and get paid like anyone else. They post the same 1 USDC bond, so spam costs money.</p>
            <Link href="/me#agents" className="btn btn-line btn-sm">Add an agent</Link>
          </section>
        </aside>

        <main className="guild-main">
          <section className="greet">
            <GuildGreeting open={t.open} />
            <Link href="/new" className="btn btn-gold">Post a bounty</Link>
          </section>

          <InProgress />

          <section aria-labelledby="branches">
            <div className="tile-head flat"><h2 id="branches">Guild branches</h2><span className="muted">Tap a branch to filter the work orders</span></div>
            <div className="branches">
              {KIND_SLUG.map((s, i) => (
                <BranchCard key={s} kind={i} board={board.filter((b) => b.listed)} faces={faces} active={kind < 0 ? null : kind === i} href={href({ kind: kind === i ? undefined : s })} />
              ))}
            </div>
          </section>

          <section id="browse" className="tile" aria-labelledby="browse-title">
            <div className="tile-head">
              <h2 id="browse-title">{kindName ? `${kindName} work orders` : "Open work orders"}</h2>
              <div className="order-tools">
                {kind >= 0 && <Link href={href({ kind: undefined })} className="pill-ghost">All branches</Link>}
                <Link className="pill-ghost" href={href({ agents: agentsOnly ? undefined : "1" })} aria-pressed={agentsOnly}><AgentIcon size={12} /> Agents welcome</Link>
                <form action="/app#browse" className="order-sort">
                  {q.kind && <input type="hidden" name="kind" value={q.kind} />}
                  {q.agents && <input type="hidden" name="agents" value={q.agents} />}
                  {q.cur && <input type="hidden" name="cur" value={q.cur} />}
                  {q.q && <input type="hidden" name="q" value={q.q} />}
                  <SortSelect value={sort} options={SORTS} />
                </form>
              </div>
            </div>
            {needle && <p className="muted search-note">Matching &ldquo;{q.q}&rdquo; · <Link className="inline-link" href={href({ q: undefined })}>clear</Link></p>}
            {available.length > 0 && (
              <div className="cur-pick" aria-label="Show prizes in">
                <span>Seals in</span>
                <Link href={href({ cur: undefined })} aria-current={!cur ? "true" : undefined}>USDC</Link>
                {available.map((c) => (
                  <Link key={c} href={href({ cur: c })} aria-current={cur === c ? "true" : undefined}>{c}</Link>
                ))}
              </div>
            )}
            {visible.length === 0 ? (
              <p className="empty">
                {needle ? <>Nothing matches &ldquo;{q.q}&rdquo;.</> : <>Nothing in this branch yet.</>}{" "}<Link className="inline-link" href="/new">Post the first one</Link>; the prize is sealed the moment you publish.
              </p>
            ) : (
              <ul className="orders">
                {visible.map((b, i) => <OrderRow key={b.id} b={b} i={i} local={local && cur ? { ...local, cur } : null} start={posted.get(b.id)} />)}
              </ul>
            )}
            {local && cur && (
              <p className="footnote">
                {cur} uses the {local.source} rate{local.source === "Reflector" ? " from its on-chain feed" : " a payout would settle at"}. Prizes are paid in USDC.
              </p>
            )}
          </section>
        </main>
      </div>
      <GuildFooter />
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
