import Link from "next/link";
import { mascot } from "@/lib/server/mascot";
import { Mark } from "@/components/Mark";
import { Runners } from "@/components/Runners";
import { FlowDemo } from "@/components/FlowDemo";
import { HowDeep } from "@/components/HowDeep";
import { BuiltOnStellar } from "@/components/StellarLogo";
import { LandingConnect } from "@/components/LandingConnect";
import { LandingBounties, type Card } from "@/components/LandingBounties";
import { loadBoard, loadEvents, totals, type Activity } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { Status } from "@/lib/server/lonca";
import { KIND_LABEL, expert, short } from "@/lib/format";
import { faces as loadFaces } from "@/lib/server/profile";
import { i18n } from "@/lib/server/lang";
import { DICT } from "@/lib/i18n";
import { LangSwitch } from "@/components/LangSwitch";

export const dynamic = "force-dynamic";

export default async function Landing() {
  const [board, allEvents] = await Promise.all([
    memo("board", 20, loadBoard),
    memo("events", 20, loadEvents).catch(() => [] as Activity[]),
  ]);
  const tot = totals(board, allEvents);
  const { t, f, lang } = await i18n();
  const d = DICT[lang];
  const now = Date.now() / 1000;
  const cards: Card[] = board
    .filter((b) => b.listed && b.status === Status.Open && b.deadline > now)
    .sort((a, b) => a.deadline - b.deadline)
    .map((b) => {
      const days = Math.max(0, Math.ceil((b.deadline - now) / 86_400));
      return {
        id: b.id, kind: KIND_LABEL[b.kind], title: b.title, reward: `${f.usd(b.total)} USDC`,
        due: days === 0 ? d.list.today : d.list.left(days),
        people: d.list.entries(b.submissions),
      };
    });
  const m = mascot();
  const people = await loadFaces().catch(() => ({} as Awaited<ReturnType<typeof loadFaces>>));
  const titles = new Map(board.map((b) => [b.id, b.title]));
  const paid = allEvents.filter((e) => e.kind === "paid").sort((a, b) => b.at - a.at);
  const winners = new Set(paid.map((e) => e.who)).size;
  const last = paid[0];
  const who = (a?: string) => (a ? people[a]?.name ?? short(a) : d.feed.someone);
  // The newest contract events, written out as one line each, for the moving strip.
  const feed = [...allEvents].filter((e) => e.kind === "paid" || e.kind === "created" || e.kind === "submitted").sort((a, b) => b.at - a.at).slice(0, 14).map((e) => ({
    key: `${e.tx}-${e.kind}-${e.who}`, tx: e.tx,
    text: e.kind === "paid" ? `${who(e.who)} ${d.feed.won} ${f.usd(e.amount ?? 0)} USDC` : e.kind === "created" ? `${d.feed.newBounty}: ${titles.get(e.id) ?? `#${e.id}`}` : `${who(e.who)} ${d.feed.entered} ${titles.get(e.id) ?? `#${e.id}`}`,
  }));

  return (
    <div className="landing-g">
      <header className="l-nav">
        <Link href="/" className="l-brand" aria-label={t("Lonca home")}>
          <Mark size={42} tile={false} />
          <span>Lonca</span>
        </Link>
        <nav aria-label={t("Main")}>
          <Link href="/app">{d.nav.bounties}</Link>
          <a href="#how">{d.nav.how}</a>
          <Link href="/forum">{d.nav.forum}</Link>
          <LangSwitch current={lang} className="on-green" />
          <LandingConnect />
        </nav>
      </header>

      <main>
        <section className="l-hero">
          <BuiltOnStellar height={20} />
          <h1>{d.hero.h1a}<br />{d.hero.h1b}</h1>
          <p>{d.hero.lede}</p>
          <div className="l-ctas">
            <Link href="/app" className="l-btn l-btn-ink">{d.hero.browse}</Link>
            <Link href="/new" className="l-btn l-btn-line">{d.hero.post}</Link>
          </div>
          <Runners still={m.still} run={m.run} />
          <dl className="l-stats">
            <div><dt>{d.stats.locked}</dt><dd>{f.usd(tot.locked)} USDC</dd></div>
            <div><dt>{d.stats.paid}</dt><dd>{f.usd(tot.paid)} USDC</dd></div>
            <div><dt>{d.stats.winners}</dt><dd>{winners}</dd></div>
            <div><dt>{d.stats.open}</dt><dd>{tot.open}</dd></div>
            {last && <div className="l-stat-link"><dt>{d.stats.last} · {f.relative(last.at)}</dt><dd><a href={expert("tx", last.tx)} target="_blank" rel="noreferrer">{f.usd(last.amount ?? 0)} USDC ↗</a></dd></div>}
          </dl>
          {feed.length > 0 && (
            <div className="l-feed" aria-label={d.stats.feed}>
              <div className="l-feed-track">
                {[0, 1].map((copy) => (
                  <span key={copy} className="l-feed-run" aria-hidden={copy === 1}>
                    {feed.map((x) => <a key={`${copy}-${x.key}`} href={expert("tx", x.tx)} target="_blank" rel="noreferrer" tabIndex={copy ? -1 : 0}><i />{x.text}</a>)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section id="how" className="l-dark">
          <div className="l-wrap">
            <h2>{d.how.title}</h2>
            <ol className="l-steps">
              {[d.how.s1, d.how.s2, d.how.s3].map(([h, p], i) => <li key={h}><span className="l-num">0{i + 1}</span><h3>{h}</h3><p>{p}</p></li>)}
            </ol>
            <FlowDemo steps={d.flow} />
            <HowDeep d={d.deep} />
          </div>
        </section>

        <section className="l-wrap l-bounties">
          <LandingBounties cards={cards} t={{ title: d.list.title, tabs: d.list.tabs, empty: d.list.empty, emptyCta: d.list.emptyCta, prize: d.list.prize }} />
        </section>

        <section className="l-wrap l-cta-wrap">
          <div className="l-cta">
            <div>
              <h2>{d.cta.h2a}<br />{d.cta.h2b}</h2>
              <p>{d.cta.p}</p>
              <Link href="/new" className="l-btn l-btn-green">{d.cta.btn}</Link>
            </div>
            <img src="/mascot/still.png" alt={t("Lonca mascot")} className="l-cta-mascot" />
          </div>
        </section>
      </main>

      <footer className="l-foot">
        <div className="l-wrap l-foot-row">
          <span className="l-brand small"><Mark size={26} tile={false} /> Lonca</span>
          <BuiltOnStellar height={18} />
          <nav><Link href="/agents">{d.foot.agents}</Link><a href="https://github.com/cansarihan/lonca" target="_blank" rel="noreferrer">GitHub</a><Link href="/stats">{d.foot.stats}</Link><Link href="/judge">{d.foot.judge}</Link></nav>
        </div>
        <p className="l-wrap">{t("Lonca is an independent project; it is not affiliated with, endorsed or sponsored by the Stellar Development Foundation. Stellar and the Stellar logo are trademarks of the Stellar Development Foundation.")}</p>
      </footer>
    </div>
  );
}
