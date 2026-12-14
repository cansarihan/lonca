import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { BountyRow } from "@/components/BountyRow";
import { Identicon } from "@/components/bits";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { faces as loadFaces } from "@/lib/server/profile";
import { Status } from "@/lib/server/lonca";
import { short, usd } from "@/lib/format";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const e = await store.event((await params).slug);
  return { title: e?.name ?? "Event", description: e?.tagline };
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const e = await store.event((await params).slug);
  if (!e) notFound();
  const [board, faces] = await Promise.all([memo("board", 20, loadBoard), loadFaces()]);
  const byId = new Map(board.map((b) => [b.id, b]));
  const bounties = e.bounties.map((id) => byId.get(id)).filter((b): b is NonNullable<typeof b> => Boolean(b));
  const open = bounties.filter((b) => b.status === Status.Open);
  const locked = open.reduce((s, b) => s + b.total, 0);
  const total = bounties.reduce((s, b) => s + b.total, 0);
  const entries = bounties.reduce((s, b) => s + b.submissions, 0);
  const next = open.map((b) => b.deadline).filter((d) => d > Date.now() / 1000).sort()[0];
  const sponsors = new Set(bounties.map((b) => b.sponsor)).size;

  return (
    <>
      <Nav />
      <main className="page">
        <header className="event-hero">
          <p className="event-org">
            <Identicon address={e.organizer} size={22} src={faces[e.organizer]?.avatar} />
            Organised by <Link href={`/u/${e.organizer}`}>{faces[e.organizer]?.name ?? short(e.organizer)}</Link>
            {e.url && <> · <a href={e.url} target="_blank" rel="noreferrer">{e.url.replace(/^https:\/\//, "")}</a></>}
          </p>
          <h1>{e.name}</h1>
          {e.tagline && <p className="lede">{e.tagline}</p>}
          <dl className="event-stats">
            <div><dt>Prize pool</dt><dd>{usd(total)}<span> USDC</span></dd></div>
            <div><dt>Still locked</dt><dd>{usd(locked)}<span> USDC</span></dd></div>
            <div><dt>Bounties</dt><dd>{bounties.length}</dd></div>
            <div><dt>Entries</dt><dd>{entries}</dd></div>
            <div><dt>Sponsors</dt><dd>{sponsors}</dd></div>
            <div><dt>Next deadline</dt><dd className="small-dd">{next ? new Date(next * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : "–"}</dd></div>
          </dl>
        </header>
        {e.description && <section className="block"><p className="event-desc">{e.description}</p></section>}
        <section className="block">
          <h2>Bounties</h2>
          <p className="muted small">Every prize below is in its own Trustless Work escrow. The event page only groups them; each bounty&apos;s sponsor and contract rules stay as they are.</p>
          <ul className="rows">{bounties.map((b) => <BountyRow key={b.id} b={b} local={null} faces={faces} />)}</ul>
        </section>
      </main>
    </>
  );
}
