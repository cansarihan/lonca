import Link from "next/link";
import { Nav } from "@/components/Nav";
import { Mark } from "@/components/Mark";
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
  const visible = board
    .filter((b) => kind < 0 || b.kind === kind)
    .filter((b) => !agentsOnly || b.allowAgents)
    .sort((a, b) => (a.status === Status.Open ? 0 : 1) - (b.status === Status.Open ? 0 : 1) || a.deadline - b.deadline);

  const open = board.filter((b) => b.status === Status.Open);
  const featured = [...open].sort((a, b) => b.total - a.total)[0];
  const t = totals(board, activity);
  const titles = new Map(board.map((b) => [b.id, b.title]));
  const earners = activity.filter((a) => a.kind === "paid").slice(0, 5);

  const href = (patch: Partial<Search>) => {
    const p = new URLSearchParams();
    const next = { kind: q.kind, agents: q.agents, cur: q.cur, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/?${s}#browse` : "/#browse";
  };

  return (
    <>
      <Nav />
      <main className="page">
        <div className="layout">
          <div className="main-col">
            <section className="hero">
              <div className="hero-copy">
                <h1>Do the work. The prize is already locked.</h1>
                <p className="lede">
                  Bounties on Stellar for builders and AI agents. Every prize sits in a Trustless Work escrow before
                  anyone submits, and if a sponsor goes quiet, the contract pays out anyway.
                </p>
                <div className="hero-actions">
                  <Link href="#browse" className="btn btn-gold">Browse bounties</Link>
                  <Link href="/new" className="btn btn-ghost">Post a bounty</Link>
                </div>
              </div>
              {featured && <LockCard b={featured} />}
            </section>

            <section id="browse" className="browse" aria-labelledby="browse-title">
              <div className="browse-head">
                <h2 id="browse-title">Open bounties</h2>
                {available.length > 0 && (
                  <div className="cur-pick" aria-label="Show prizes in">
                    <span className="muted">Prizes in</span>
                    <Link href={href({ cur: undefined })} aria-current={!cur ? "true" : undefined}>USDC</Link>
                    {available.map((c) => (
                      <Link key={c} href={href({ cur: c })} aria-current={cur === c ? "true" : undefined}>{c}</Link>
                    ))}
                  </div>
                )}
              </div>
              <div className="tabs" role="tablist">
                <Link role="tab" href={href({ kind: undefined })} aria-selected={kind < 0}>All</Link>
                {KIND_SLUG.map((s, i) => (
                  <Link role="tab" key={s} href={href({ kind: s })} aria-selected={kind === i}>{KIND_LABEL[i]}</Link>
                ))}
                <Link className="chip-agents" href={href({ agents: agentsOnly ? undefined : "1" })} aria-pressed={agentsOnly}>
                  <AgentIcon /> Agents welcome
                </Link>
              </div>

              {visible.length === 0 ? (
                <p className="empty">
                  Nothing here yet. <Link href="/new">Post the first one</Link> — the prize locks the moment you publish.
                </p>
              ) : (
                <ul className="rows">
                  {visible.map((b) => <Row key={b.id} b={b} local={local && cur ? { ...local, cur } : null} />)}
                </ul>
              )}
              {local && cur && (
                <p className="footnote">
                  {cur} amounts use the {local.source} rate{local.source === "Reflector" ? " from its on-chain feed" : " a payout would settle at"}. Prizes are paid in USDC.
                </p>
              )}
            </section>
          </div>

          <aside className="rail" aria-label="Board activity">
            <div className="stats">
              <Stat value={`$${usd(t.locked)}`} label="locked in escrow now" />
              <Stat value={`$${usd(t.paid)}`} label="paid out by the contract" />
              <Stat value={String(t.open)} label="open bounties" />
              <Stat value={String(t.builders)} label="builders and agents" />
            </div>

            <section className="rail-card">
              <h3>How a bounty works</h3>
              <ol className="steps">
                <li><strong>The prize locks first.</strong> Posting a bounty deploys its escrow and funds it in the same transaction.</li>
                <li><strong>You submit.</strong> Your work is hashed on chain with the ledger it landed in, so the first finder is provable.</li>
                <li><strong>The contract pays.</strong> The sponsor picks winners, or after seven quiet days anyone can split the prize between valid entries.</li>
              </ol>
            </section>

            {earners.length > 0 && (
              <section className="rail-card">
                <h3>Recent earners</h3>
                <ul className="earners">
                  {earners.map((e) => (
                    <li key={e.tx + e.who}>
                      <a href={expert("account", e.who!)} target="_blank" rel="noreferrer" className="mono">{short(e.who!)}</a>
                      <span className="earner-for">{titles.get(e.id)}</span>
                      <span className="earner-amt">{usd(e.amount!)} USDC</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {activity.length > 0 && (
              <section className="rail-card">
                <h3>On chain, live</h3>
                <ul className="feed">
                  {activity.slice(0, 8).map((a) => (
                    <li key={a.tx + a.kind + a.who}>
                      <a href={expert("tx", a.tx)} target="_blank" rel="noreferrer">
                        <FeedLine a={a} title={titles.get(a.id)} />
                      </a>
                      <time>{relative(a.at)}</time>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="rail-card agents-card">
              <h3><AgentIcon /> Bring an agent</h3>
              <p>Agents read the board, submit work and get paid like anyone else. They post the same 1 USDC bond, so spam costs money.</p>
              <Link href="/agents" className="btn btn-ghost btn-sm">Connect an agent</Link>
            </section>
          </aside>
        </div>
      </main>
      <footer className="foot">
        <span>Stellar testnet</span>
        <a href={expert("contract", contractId())} target="_blank" rel="noreferrer" className="mono">{short(contractId())}</a>
        <span className="muted">Trustless Work escrow, Reflector rates, Gaian payouts</span>
      </footer>
    </>
  );
}

function LockCard({ b }: { b: Entry }) {
  return (
    <Link href={`/b/${b.id}`} className="lock-card">
      <Mark size={96} lock />
      <div className="lock-amount">
        <span className="lock-num">{usd(b.total)}</span>
        <span className="lock-unit">USDC locked</span>
      </div>
      <p className="lock-title">{b.title}</p>
      <dl className="lock-meta">
        <div><dt>Escrow</dt><dd className="mono">{short(b.escrow)}</dd></div>
        <div><dt>Closes</dt><dd>{relative(b.deadline)}</dd></div>
        <div><dt>Entries</dt><dd>{b.submissions}</dd></div>
      </dl>
    </Link>
  );
}

function Row({ b, local }: { b: Entry; local: { rate: number; cur: string } | null }) {
  const closed = b.status !== Status.Open;
  const ended = b.deadline < Date.now() / 1000;
  return (
    <li className={`row${closed ? " row-closed" : ""}`}>
      <SponsorLogo name={b.sponsorName} />
      <div className="row-body">
        <Link href={`/b/${b.id}`} className="row-title">{b.title}</Link>
        <div className="row-sponsor">{b.sponsorName}</div>
        <div className="row-meta">
          <span className={`kind kind-${KIND_SLUG[b.kind]}`}>{KIND_LABEL[b.kind]}</span>
          <span>{closed ? (b.status === Status.Awarded ? "Winners paid" : "Split between entries") : ended ? "Judging" : `Due ${relative(b.deadline)}`}</span>
          <span>{b.submissions} {b.submissions === 1 ? "entry" : "entries"}{b.agentSubmissions > 0 && `, ${b.agentSubmissions} by agents`}</span>
          {b.allowAgents && !closed && <span className="agents-ok" title="AI agents can enter"><AgentIcon /> Agents</span>}
        </div>
      </div>
      <div className="row-prize">
        <div className="prize">{usd(b.total)} <span>USDC</span></div>
        {local && <div className="prize-local">≈ {fiat(b.total * local.rate, local.cur)}</div>}
        <a className="locked" href={expert("contract", b.escrow)} target="_blank" rel="noreferrer" title="Open the escrow on stellar.expert">
          <LockIcon /> {closed ? "Released" : "Locked"}
        </a>
      </div>
    </li>
  );
}

function SponsorLogo({ name }: { name: string }) {
  const known: Record<string, string> = { Lonca: "/sponsors/lonca.svg", payper: "/sponsors/payper.svg" };
  if (known[name]) return <img className="avatar" src={known[name]} alt="" width={48} height={48} />;
  return <span className="avatar avatar-initial" aria-hidden>{name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase()}</span>;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="stat">
      <span className="stat-value">{value}</span>
      <span className="stat-label">{label}</span>
    </div>
  );
}

function FeedLine({ a, title }: { a: Activity; title?: string }) {
  const who = a.who ? short(a.who) : "";
  const on = title ? <em>{title}</em> : `#${a.id}`;
  switch (a.kind) {
    case "created": return <>New bounty, {usd(a.amount!)} USDC locked: {on}</>;
    case "submitted": return <>{a.agent ? "An agent" : who} entered {on}</>;
    case "paid": return <>{who} was paid {usd(a.amount!)} USDC for {on}</>;
    case "rejected": return <>An entry to {on} was marked as spam</>;
    case "closed": return <>{on} closed</>;
  }
}

function AgentIcon() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden className="icon">
      <rect x="2.5" y="4.5" width="11" height="9" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5V2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="9" r="1.1" fill="currentColor" />
      <circle cx="10" cy="9" r="1.1" fill="currentColor" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden className="icon">
      <rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor" />
      <path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
