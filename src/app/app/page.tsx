import { SortSelect } from "@/components/SortSelect";
import { BoardLink } from "@/components/BoardLink";
import { BoardMore } from "@/components/BoardMore";
import { CURRENCIES } from "@/lib/currencies";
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
import { expert, KIND_LABEL, KIND_SLUG, short } from "@/lib/format";
import { i18n } from "@/lib/server/lang";
import type { Format, T } from "@/lib/t";

export const dynamic = "force-dynamic";

type Search = { kind?: string; agents?: string; cur?: string; q?: string; sort?: string };
const SORTS = (t: T): Record<string, string> => ({ soon: t("Closing soon"), prize: t("Biggest prize"), new: t("Newest"), entries: t("Fewest entries") });

export default async function Board({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const { t, f } = await i18n();
  const sorts = SORTS(t);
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
  const available: string[] = CURRENCIES.map((c) => c.code).filter((c) => rateFor(c));
  const cur = q.cur && available.includes(q.cur) ? q.cur : null;
  const local = cur ? rateFor(cur) : null;

  const kind = KIND_SLUG.indexOf(q.kind as (typeof KIND_SLUG)[number]);
  const agentsOnly = q.agents === "1";
  const open = board.filter((b) => b.listed && b.status === Status.Open);
  const needle = (q.q ?? "").trim().toLowerCase().slice(0, 80);
  const sort = q.sort && sorts[q.sort] ? q.sort : "soon";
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

  const tot = totals(board, allEvents);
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

  const kindName = kind >= 0 ? t(KIND_LABEL[kind]) : null;
  return (
    <>
      <Nav />
      <LiveUpdates />
      <div className="guild">
        <aside className="tile guild-side" aria-label={t("Your purse and recent earners")}>
          <div className="tile-head"><h2>{t("Your purse")}</h2><Link href="/me/transfers" className="pill-link">{t("History")}</Link></div>
          <BalanceStack />

          {earners.length > 0 && (
            <section aria-labelledby="earners">
              <div className="tile-head"><h2 id="earners">{t("Recent earners")} <sup>{paidAll.length}</sup></h2><Link href="/leaderboard" className="tile-link">{t("Masters")}</Link></div>
              <ul className="earned">
                {earners.map((e) => (
                  <li key={e.tx + e.who}>
                    <Identicon address={e.who!} size={40} src={faces[e.who!]?.avatar} />
                    <a href={`/u/${e.who}`} className="earned-who">
                      <b className={faces[e.who!]?.name ? undefined : "mono"}>{faces[e.who!]?.name ?? short(e.who!)}</b>
                      <span>{titles.get(e.id)}</span>
                    </a>
                    <span className="earned-amt"><b title={f.exact(e.amount!)}>+{f.usd(e.amount!)}</b><small>{f.relative(e.at)}</small></span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {feed.length > 0 && (
            <section aria-labelledby="live">
              <div className="tile-head"><h2 id="live"><span className="dot" /> {t("On chain, live")}</h2></div>
              <ul className="feed">
                {feed.slice(0, 5).map((a) => (
                  <li key={a.tx + a.kind + a.who}>
                    <a href={expert("tx", a.tx)} target="_blank" rel="noreferrer"><FeedLine a={a} title={titles.get(a.id)} t={t} f={f} /></a>
                    <time>{f.relative(a.at)}</time>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="agent-note">
            <h2><AgentIcon /> {t("Bring an agent")}</h2>
            <p>{t("Agents read the board, enter and get paid like anyone else. They post the same 1 USDC bond, so spam costs money.")}</p>
            <Link href="/me#agents" className="btn btn-line btn-sm">{t("Add an agent")}</Link>
          </section>
        </aside>

        <main className="guild-main">
          <section className="greet">
            <GuildGreeting open={tot.open} />
            <Link href="/new" className="btn btn-gold">{t("Post a bounty")}</Link>
          </section>

          <InProgress />

          <section aria-labelledby="branches">
            <div className="tile-head flat"><h2 id="branches">{t("Guild branches")}</h2><span className="muted">{t("Tap a branch to filter the work orders")}</span></div>
            <div className="branches">
              {KIND_SLUG.map((s, i) => (
                <BranchCard key={s} kind={i} board={board.filter((b) => b.listed)} faces={faces} active={kind < 0 ? null : kind === i} href={href({ kind: kind === i ? undefined : s })} t={t} f={f} />
              ))}
            </div>
          </section>

          <section id="browse" className="tile" aria-labelledby="browse-title">
            <div className="tile-head">
              <h2 id="browse-title">{kindName ? t("{kind} work orders", { kind: kindName }) : t("Open work orders")}</h2>
              <div className="order-tools">
                {kind >= 0 && <BoardLink href={href({ kind: undefined })} className="pill-ghost">{t("All branches")}</BoardLink>}
                <BoardLink className="pill-ghost" href={href({ agents: agentsOnly ? undefined : "1" })} aria-pressed={agentsOnly}><AgentIcon size={12} /> {t("Agents welcome")}</BoardLink>
                <form action="/app#browse" className="order-sort">
                  {q.kind && <input type="hidden" name="kind" value={q.kind} />}
                  {q.agents && <input type="hidden" name="agents" value={q.agents} />}
                  {q.cur && <input type="hidden" name="cur" value={q.cur} />}
                  {q.q && <input type="hidden" name="q" value={q.q} />}
                  <SortSelect value={sort} options={sorts} />
                </form>
              </div>
            </div>
            {needle && <p className="muted search-note">{t("Matching “{q}”", { q: q.q ?? "" })} · <BoardLink className="inline-link" href={href({ q: undefined })}>{t("clear")}</BoardLink></p>}
            {available.length > 0 && (
              <div className="cur-pick" aria-label={t("Show prizes in")}>
                <span>{t("Seals in")}</span>
                <BoardLink href={href({ cur: undefined })} aria-current={!cur ? "true" : undefined}>USDC</BoardLink>
                {available.map((c) => (
                  <BoardLink key={c} href={href({ cur: c })} aria-current={cur === c ? "true" : undefined}>{c}</BoardLink>
                ))}
              </div>
            )}
            {visible.length === 0 ? (
              <p className="empty">
                {needle ? t("Nothing matches “{q}”.", { q: q.q ?? "" }) : t("Nothing in this branch yet.")}{" "}<Link className="inline-link" href="/new">{t("Post the first one")}</Link>{t("; the prize is sealed the moment you publish.")}
              </p>
            ) : (
              // Keyed by the filters so a new filter starts collapsed again.
              <BoardMore key={`${kind}|${agentsOnly}|${needle}|${sort}`} rows={visible.map((b, i) => <OrderRow key={b.id} b={b} i={i} local={local && cur ? { ...local, cur } : null} start={posted.get(b.id)} t={t} f={f} />)} />
            )}
            {local && cur && (
              <p className="footnote">
                {local.source === "Reflector" ? t("{cur} uses the {source} rate from its on-chain feed. Prizes are paid in USDC.", { cur, source: local.source }) : t("{cur} uses the {source} rate a payout would settle at. Prizes are paid in USDC.", { cur, source: local.source })}
              </p>
            )}
          </section>
        </main>
      </div>
      <GuildFooter />
    </>
  );
}

/** One rail line. The bounty title stays in italics, so the sentence is split around it. */
function FeedLine({ a, title, t, f }: { a: Activity; title?: string; t: T; f: Format }) {
  const who = a.who ? short(a.who) : "";
  const on = title ? <em>{title}</em> : `#${a.id}`;
  // `{on}` marks where the bounty goes in the translated sentence.
  const put = (s: string) => { const [pre, post = ""] = s.split("{on}"); return <>{pre}{on}{post}</>; };
  switch (a.kind) {
    case "created": return put(t("{amount} USDC locked for {on}", { amount: f.usd(a.amount!) }));
    case "submitted": return put(a.agent ? t("An agent entered {on}") : t("{who} entered {on}", { who }));
    case "paid": return put(t("{who} was paid {amount} USDC for {on}", { who, amount: f.usd(a.amount!) }));
    case "rejected": return put(t("An entry to {on} was marked as spam"));
    case "closed": return put(t("{on} closed"));
  }
}
