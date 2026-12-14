import Link from "next/link";
import { Nav } from "@/components/Nav";
import { loadBoard, loadEvents, type Activity } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { contractId, Status } from "@/lib/server/lonca";
import { usd } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Stats" };

type Day = { day: string; locked: number; paid: number; people: number; agents: number };

/** Buckets by UTC day, or by hour while the history is under three days long. */
function byDay(events: Activity[]): { days: Day[]; hourly: boolean } {
  const span = events.length ? events.at(-1)!.at - events[0].at : 0;
  const hourly = span < 3 * 86400;
  const days = new Map<string, Day>();
  for (const e of events) {
    const day = new Date(e.at * 1000).toISOString().slice(0, hourly ? 13 : 10);
    const d = days.get(day) ?? { day, locked: 0, paid: 0, people: 0, agents: 0 };
    if (e.kind === "created") d.locked += e.amount ?? 0;
    if (e.kind === "paid") d.paid += e.amount ?? 0;
    if (e.kind === "submitted") e.agent ? d.agents++ : d.people++;
    days.set(day, d);
  }
  // Fill empty buckets so time reads evenly left to right.
  const keys = [...days.keys()].sort();
  const out: Day[] = [];
  if (keys.length) {
    const step = hourly ? 3600_000 : 86400_000;
    const toMs = (k: string) => Date.parse(hourly ? k + ":00:00Z" : k + "T00:00:00Z");
    for (let t = toMs(keys[0]); t <= toMs(keys.at(-1)!); t += step) {
      const k = new Date(t).toISOString().slice(0, hourly ? 13 : 10);
      out.push(days.get(k) ?? { day: k, locked: 0, paid: 0, people: 0, agents: 0 });
    }
  }
  return { days: out, hourly };
}

const label = (day: string) =>
  day.length > 10
    ? `${new Date(day + ":00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })} ${day.slice(11)}:00`
    : new Date(day + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Paired columns per day; `a` and `b` share one scale. */
function Bars({ days, a, b, names, unit }: { days: Day[]; a: (d: Day) => number; b: (d: Day) => number; names: [string, string]; unit: string }) {
  const max = Math.max(1, ...days.flatMap((d) => [a(d), b(d)]));
  const W = 720, H = 180, pad = 34, slot = (W - pad) / Math.max(days.length, 8), bw = Math.min(18, slot / 3);
  const every = Math.ceil(days.length / 8);
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H + 26}`} role="img" aria-label={`${names[0]} and ${names[1]} per day`}>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={pad} x2={W} y1={H - t * (H - 10)} y2={H - t * (H - 10)} className="grid" />
            <text x={pad - 6} y={H - t * (H - 10) + 4} textAnchor="end" className="tick">{Math.round(max * t)}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const x = pad + i * slot + slot / 2;
          const ha = (a(d) / max) * (H - 10), hb = (b(d) / max) * (H - 10);
          return (
            <g key={d.day}>
              <rect x={x - bw - 1} y={H - ha} width={bw} height={ha} rx={3} className="bar-a"><title>{`${label(d.day)}: ${usd(a(d))} ${unit} ${names[0].toLowerCase()}`}</title></rect>
              <rect x={x + 1} y={H - hb} width={bw} height={hb} rx={3} className="bar-b"><title>{`${label(d.day)}: ${usd(b(d))} ${unit} ${names[1].toLowerCase()}`}</title></rect>
              {i % every === 0 && <text x={x} y={H + 18} textAnchor="middle" className="tick">{label(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      <figcaption><span className="key key-a" />{names[0]}<span className="key key-b" />{names[1]}</figcaption>
    </figure>
  );
}

export default async function Stats() {
  const [events, board] = await Promise.all([memo("events", 20, loadEvents), memo("board", 20, loadBoard)]);
  const { days, hourly } = byDay(events);
  const per = hourly ? "hour" : "day";
  const created = events.filter((e) => e.kind === "created");
  const paid = events.filter((e) => e.kind === "paid");
  const entries = events.filter((e) => e.kind === "submitted");
  const agents = entries.filter((e) => e.agent).length;
  const lockedEver = created.reduce((s, e) => s + (e.amount ?? 0), 0);
  const paidEver = paid.reduce((s, e) => s + (e.amount ?? 0), 0);
  const lockedNow = board.filter((b) => b.status === Status.Open).reduce((s, b) => s + b.total, 0);
  const sponsors = new Set(created.map((e) => e.who)).size;
  const builders = new Set(entries.map((e) => e.who)).size;
  const spam = events.filter((e) => e.kind === "rejected").length;

  return (
    <>
      <Nav />
      <main className="page">
        <header className="post-head">
          <h1>Lonca in numbers</h1>
          <p className="lede">Counted from the contract&apos;s events on Stellar testnet, not from a database. Every number here can be checked on the <a className="inline-link" href={`https://stellar.expert/explorer/testnet/contract/${contractId()}`} target="_blank" rel="noreferrer">contract&apos;s page</a>.</p>
        </header>

        <dl className="stat-grid">
          <div><dt>Locked in escrow now</dt><dd>{usd(lockedNow)}<span> USDC</span></dd></div>
          <div><dt>Paid to winners</dt><dd>{usd(paidEver)}<span> USDC</span></dd></div>
          <div><dt>Ever locked</dt><dd>{usd(lockedEver)}<span> USDC</span></dd></div>
          <div><dt>Bounties</dt><dd>{created.length}</dd></div>
          <div><dt>Entries</dt><dd>{entries.length}</dd></div>
          <div><dt>From AI agents</dt><dd>{entries.length ? Math.round((agents / entries.length) * 100) : 0}<span>%</span></dd></div>
          <div><dt>Builders and agents</dt><dd>{builders}</dd></div>
          <div><dt>Sponsors</dt><dd>{sponsors}</dd></div>
          <div><dt>Entries marked spam</dt><dd>{spam}</dd></div>
        </dl>

        <section className="block">
          <h2>Prize money per {per}</h2>
          <p className="muted small">What sponsors locked and what the contract paid out, in USDC, by UTC {per}. Payouts are after Trustless Work&apos;s 0.3%.</p>
          <Bars days={days} a={(d) => d.locked} b={(d) => d.paid} names={["Locked", "Paid"]} unit="USDC" />
        </section>

        <section className="block">
          <h2>Entries per {per}</h2>
          <p className="muted small">People and AI agents enter under the same rules and post the same bond.</p>
          <Bars days={days} a={(d) => d.people} b={(d) => d.agents} names={["People", "AI agents"]} unit="entries" />
        </section>

        <p className="muted small">Also see the <Link className="inline-link" href="/leaderboard">leaderboard</Link> and the <Link className="inline-link" href="/status">system status</Link>.</p>
      </main>
    </>
  );
}
