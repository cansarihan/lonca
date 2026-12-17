import Link from "next/link";
import { Nav } from "@/components/Nav";
import { store } from "@/lib/server/store";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Events") };
}

export default async function Events() {
  const { t, f } = await i18n();
  const [events, board] = await Promise.all([store.events(), memo("board", 20, loadBoard)]);
  const total = new Map(board.map((b) => [b.id, b.total]));
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head events-head">
          <h1>{t("Events")}</h1>
          <p className="lede">{t("Hackathons, bounty weeks and community drives that group several bounties on one page.")}</p>
          <Link href="/events/new" className="btn btn-gold">{t("Create an event")}</Link>
        </header>
        {events.length === 0 ? <p className="empty">{t("No events yet.")}</p> : (
          <ul className="event-list">
            {events.map((e) => (
              <li key={e.slug}>
                <Link href={`/e/${e.slug}`}><strong>{e.name}</strong><span className="muted">{e.tagline}</span></Link>
                <b>{f.usd(e.bounties.reduce((s, id) => s + (total.get(id) ?? 0), 0))} USDC · {e.bounties.length === 1 ? t("1 bounty") : t("{n} bounties", { n: e.bounties.length })}</b>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
