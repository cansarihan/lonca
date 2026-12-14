import Link from "next/link";
import { Nav } from "@/components/Nav";
import { store } from "@/lib/server/store";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { usd } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata = { title: "Events" };

export default async function Events() {
  const [events, board] = await Promise.all([store.events(), memo("board", 20, loadBoard)]);
  const total = new Map(board.map((b) => [b.id, b.total]));
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>Events</h1>
          <p className="lede">Hackathons, bounty weeks and community drives that group several bounties on one page.</p>
          <Link href="/events/new" className="btn btn-gold">Create an event</Link>
        </header>
        {events.length === 0 ? <p className="empty">No events yet.</p> : (
          <ul className="event-list">
            {events.map((e) => (
              <li key={e.slug}>
                <Link href={`/e/${e.slug}`}><strong>{e.name}</strong><span className="muted">{e.tagline}</span></Link>
                <b>{usd(e.bounties.reduce((s, id) => s + (total.get(id) ?? 0), 0))} USDC · {e.bounties.length} bounties</b>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
