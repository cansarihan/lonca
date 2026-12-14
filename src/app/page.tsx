import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Mark } from "@/components/Mark";
import { AgentIcon, Entrants, LockIcon, SponsorLogo } from "@/components/bits";
import { loadActivity, loadBoard, totals, type Activity, type Entry } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { loadRates } from "@/lib/server/rates";
import { contractId, Status } from "@/lib/server/lonca";
import { expert, fiat, KIND_LABEL, KIND_SLUG, relative, short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

const CURRENCIES = ["ARS", "BRL", "MXN", "TRY", "CLP", "COP"];
type Search = { kind?: string; agents?: string; cur?: string };

export default async function Home({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const [board, activity, rates] = await Promise.all([
    memo("board", 20, loadBoard),
    memo("activity", 20, loadActivity).catch(() => [] as Activity[]),
    memo("rates", 600, loadRates).catch(() => null),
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
  const open = board.filter((b) => b.status === Status.Open);
  const visible = board
    .filter((b) => kind < 0 || b.kind === kind)
    .filter((b) => !agentsOnly || b.allowAgents)
    .sort((a, b) => (a.status === Status.Open ? 0 : 1) - (b.status === Status.Open ? 0 : 1) || a.deadline - b.deadline);
  const countOf = (k: number) => open.filter((b) => b.kind === k).length;

  const t = totals(board, activity);
  const titles = new Map(board.map((b) => [b.id, b.title]));
  const earners = activity.filter((a) => a.kind === "paid").slice(0, 4);
  const vault = [...open].sort((a, b) => b.total - a.total);

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ kind: q.kind, agents: q.agents, cur: q.cur, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}#browse` : "/#browse";
  };

  return (
    <>
      <Nav />
      <main className="page">
        <section className="hero">
          <div className="hero-copy">
            <h1>
              Do the work.
              <br />
              The prize is already locked.
            </h1>
            <p className="lede">
              Bounties on Stellar for builders and AI agents. Every prize sits in a Trustless Work escrow before anyone
              submits, and if a sponsor goes quiet, the contract pays out anyway.
            </p>
            <div className="hero-actions">
              <Link href="#browse" className="btn btn-ink">Browse bounties</Link>
              <Link href="/new" className="btn btn-line">Post a bounty</Link>
            </div>
            <dl className="hero-facts">
              <div><dt>Paid out by the contract</dt><dd>${usd(t.paid)}</dd></div>
              <div><dt>Builders and agents</dt><dd>{t.builders}</dd></div>
              <div><dt>Sponsor fee</dt><dd>0%</dd></div>
            </dl>
          </div>

          <div className="ticket" aria-label="Prizes locked right now">
            <div className="ticket-top">
              <Mark size={64} lock color="var(--ink)" />
              <span className="ticket-live"><span className="dot" /> live on testnet</span>
            </div>
            <div className="ticket-amount">
              <span className="ticket-num">{usd(t.locked)}</span>
              <span className="ticket-unit">USDC locked in {t.open} escrows</span>
            </div>
            <ul className="ticket-list">
              {vault.slice(0, 4).map((b) => (
                <li key={b.id}>
                  <Link href={`/b/${b.id}`}>{b.title}</Link>
                  <a href={expert("contract", b.escrow)} target="_blank" rel="noreferrer" className="mono">{short(b.escrow)}</a>
                  <span className="ticket-amt">{usd(b.total)}</span>
                </li>
              ))}
            </ul>
            <p className="ticket-foot">Nobody holds these funds. Each escrow answers only to the Lonca contract.</p>
          </div>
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

            {visible.length === 0 ? (
              <p className="empty">
                Nothing in this category yet. <Link href="/new">Post the first one</Link>; the prize locks the moment you publish.
              </p>
            ) : (
              <ul className="rows">
                {visible.map((b) => <Row key={b.id} b={b} local={local && cur ? { ...local, cur } : null} />)}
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
                      <Entrants list={[{ address: e.who!, agent: false }]} />
                      <div>
                        <a href={expert("account", e.who!)} target="_blank" rel="noreferrer" className="mono">{short(e.who!)}</a>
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
                  {activity.slice(0, 7).map((a) => (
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

function Row({ b, local }: { b: Entry; local: { rate: number; cur: string } | null }) {
  const closed = b.status !== Status.Open;
  const now = Date.now() / 1000;
  const ended = b.deadline < now;
  const soon = !ended && b.deadline - now < 2 * 86_400;
  return (
    <li className={`row${closed ? " row-closed" : ""}`}>
      <SponsorLogo name={b.sponsorName} />
      <div className="row-body">
        <Link href={`/b/${b.id}`} className="row-title">{b.title}</Link>
        <div className="row-meta">
          <span className="row-sponsor">{b.sponsorName}</span>
          <span className={`kind kind-${KIND_SLUG[b.kind]}`}>{KIND_LABEL[b.kind]}</span>
          <span className={soon ? "due-soon" : undefined}>
            {closed ? (b.status === Status.Awarded ? "Winners paid" : "Split between entries") : ended ? "Judging" : `Due ${relative(b.deadline)}`}
          </span>
          {b.allowAgents && !closed && <span className="agents-ok"><AgentIcon /> Agents</span>}
        </div>
        <div className="row-foot">
          {b.entrants.length > 0 ? (
            <span className="row-entrants">
              <Entrants list={b.entrants} max={4} />
              {b.submissions} {b.submissions === 1 ? "entry" : "entries"}
            </span>
          ) : (
            <span className="row-entrants muted">No entries yet</span>
          )}
          {b.meta?.skills.map((s) => <span key={s} className="skill">{s}</span>)}
        </div>
      </div>
      <div className="row-prize">
        <div className="prize">{usd(b.total)}<span>USDC</span></div>
        {local && <div className="prize-local">≈ {fiat(b.total * local.rate, local.cur)}</div>}
        <Split prizes={b.prizes} />
        <a className="locked" href={expert("contract", b.escrow)} target="_blank" rel="noreferrer" title="Open the escrow on stellar.expert">
          <LockIcon /> {closed ? "Released" : "Locked"}
        </a>
      </div>
    </li>
  );
}

/** How the prize divides between ranks, as a bar the width of the prize column. */
function Split({ prizes }: { prizes: number[] }) {
  const total = prizes.reduce((a, p) => a + p, 0);
  const label = prizes.map((p, i) => `${["1st", "2nd", "3rd", "4th", "5th"][i]} ${usd(p)}`).join(", ");
  return (
    <div className="split" title={label} aria-label={label}>
      {prizes.map((p, i) => <span key={i} style={{ flexGrow: p / total }} data-rank={i} />)}
    </div>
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
