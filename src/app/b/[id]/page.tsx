import Link from "next/link";
import { claimAll } from "@/lib/server/keeper";
import { placeT, winT } from "@/lib/placeT";
import { i18n } from "@/lib/server/lang";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { Nav } from "@/components/Nav";
import { LiveUpdates } from "@/components/LiveUpdates";
import { isPullUrl, pullInfo } from "@/lib/server/github";
import { Questions } from "@/components/Questions";
import { store } from "@/lib/server/store";
import { memo } from "@/lib/server/memo";
import { Vote } from "@/components/Vote";
import { AgentIcon, Identicon, LockIcon, SponsorLogo } from "@/components/bits";
import { faces as loadFaces } from "@/lib/server/profile";
import { BountyActions } from "@/components/BountyActions";
import { escrowBalance, loadDetail, loadHistory, type Activity, type Detail } from "@/lib/server/board";
import { Timeline } from "@/components/Timeline";
import { DetailTabs } from "@/components/DetailTabs";
import { Countdown, Share } from "@/components/Live";
import { Kind, Status, fromUnits } from "@/lib/server/lonca";
import { expert, KIND_LABEL, KIND_SLUG, short } from "@/lib/format";

export const dynamic = "force-dynamic";

/** Puts a live element where `{time}` sits in a translated sentence. */
const around = (s: string, node: ReactNode) => { const [a, b = ""] = s.split("{time}"); return <>{a}{node}{b}</>; };

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await memo(`detail:${Number(id)}`, 10, () => loadDetail(Number(id))).catch(() => null);
  const { t } = await i18n();
  return { title: d ? d.title : t("Bounty") };
}

export default async function BountyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n < 1) notFound();
  // Cached for 10 s and served stale while it refreshes; writes to this bounty clear "detail".
  const d: Detail | null = await memo(`detail:${n}`, 10, () => loadDetail(n)).catch(() => null);
  if (!d) notFound();
  const { t, f } = await i18n();
  const usd = f.usd;
  const when = (x: number) => f.date(x, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  const placeName = (i: number, bug: boolean) => placeT(t, i, bug);
  const winName = (rank: number, bug: boolean) => winT(t, rank, bug);
  const [held, faces, history, questions, votes] = await Promise.all([
    memo(`detail:escrow:${n}`, 10, () => escrowBalance(d.escrow)).catch(() => null), loadFaces(), loadHistory(n).catch(() => [] as Activity[]),
    store.questions(n), store.votes(n),
  ]);
  const names = Object.fromEntries(Object.entries(faces).map(([k, v]) => [k, v.name]));
  const h = await headers();
  const host = h.get("host") ?? "localhost:3100";
  const origin = `${h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https")}://${host}`;

  const now = Math.floor(Date.now() / 1000);
  const open = d.status === Status.Open;
  const phase = !open ? "closed" : now < d.deadline ? "entries" : now < d.judgeEnd ? "judging" : "settle";
  // Payouts that a restart interrupted resume the next time anyone opens the bounty.
  // At most once a minute per bounty, so page views don't flood the RPC with the same reads.
  if (!open && d.entries.some((e) => !e.submission.claimed)) void memo(`claim:${d.id}`, 60, () => claimAll(d.id)).catch(() => {});
  const isBug = d.kind === Kind.Bug;
  // People's choice: free signed votes once entries are visible. The leader needs at least 3 votes.
  const votingOpen = !isBug && Date.now() / 1000 >= d.deadline && d.entries.length > 1;
  const tally = new Map<string, number>();
  for (const to of Object.values(votes)) tally.set(to, (tally.get(to) ?? 0) + 1);
  const leader = [...tally].sort((a, b) => b[1] - a[1])[0];
  const peoplesChoice = leader && leader[1] >= 3 && [...tally.values()].filter((v) => v === leader[1]).length === 1 ? leader[0] : null;
  // GitHub pull requests that entries link to, so a sponsor sees "merged" without leaving.
  const pulls = new Map((await Promise.all(d.entries.filter((e) => isPullUrl(e.meta?.link)).map(async (e) => [e.address, await pullInfo(e.meta!.link!)] as const))));
  // Entries stay hidden while the bounty is open, so nobody can copy someone else's work.
  const sealedUntilClose = !isBug && Date.now() / 1000 < d.deadline;
  const entries = [...d.entries].sort((a, b) => Number(a.submission.at) - Number(b.submission.at));
  const winners = entries.filter((e) => e.win).sort((a, b) => (a.win!.rank || 99) - (b.win!.rank || 99));

  return (
    <>
      <Nav />
      <LiveUpdates bounty={d.id} />
      <main className="page detail">
        <Link href="/app" className="back">← {t("All bounties")}</Link>

        <header className="detail-head">
          <SponsorLogo name={d.sponsorName} logo={d.verified} size={64} />
          <div>
            <h1>{d.title}</h1>
            <div className="row-meta">
              <span className="row-sponsor">{d.sponsorName}{d.verified !== undefined && (
                d.domain
                  ? <span className="verified" title={t("{domain} lists this sponsor's account in its stellar.toml (SEP-1)", { domain: d.domain })}>✓ {d.domain}</span>
                  : <span className="verified" title={t("Lonca verified this sponsor's address")}>✓</span>
              )}</span>
              <span className={`kind kind-${KIND_SLUG[d.kind]}`}>{t(KIND_LABEL[d.kind])}</span>
              {d.allowAgents && <span className="agents-ok"><AgentIcon /> {t("Agents welcome")}</span>}
              {d.meta?.buildersOnly && <span className="builder-badge" title={t("Entries only from accounts that proved a GitHub login")}>{t("Verified builders only")}</span>}
              <span className={`phase phase-${phase}`}>
                {phase === "entries" && around(t("Open, closes in {time}"), <Countdown to={d.deadline} done={t("now")} />)}
                {phase === "judging" && around(t("Judging, {time} left"), <Countdown to={d.judgeEnd} done={t("ending")} />)}
                {phase === "settle" && t("Ready to settle")}
                {phase === "closed" && (d.status === Status.Awarded ? t("Winners paid") : t("Split between entries"))}
              </span>
            </div>
          </div>
          <Share title={d.title} total={usd(d.total)} />
        </header>

        <dl className="dstats">
          <div><dt>{t("Prize")}</dt><dd title={f.exact(d.total)}>{usd(d.total)} <small>USDC</small></dd></div>
          <div><dt>{t("Entries")}</dt><dd>{entries.length}</dd></div>
          <div><dt>{phase === "entries" ? t("Closes") : t("Closed")}</dt><dd>{f.date(d.deadline, { day: "numeric", month: "short", timeZone: "UTC" })}</dd></div>
          <div title={t("Returned when your entry isn't marked as spam")}><dt>{t("Bond")}</dt><dd>1 <small>{t("USDC, refunded")}</small></dd></div>
        </dl>

        <div className="detail-grid">
          <div className="detail-main">
            <DetailTabs label={t("Bounty sections")} sections={{ questions: "brief" }} tabs={[
              { id: "brief", label: t("Brief"), body: (<>
            {!isBug && !sealedUntilClose && winners.length > 0 && (
              <section className="block showcase-win">
                <h2>{t("Winning work")}</h2>
                <ul className="winwall">
                  {winners.map((e) => {
                    const link = e.meta?.link;
                    const img = link && /\.(png|jpe?g|gif|webp|svg)(\?.*)?$/i.test(link);
                    return (
                      <li key={e.address} className={`winwall-card r${e.win!.rank}`}>
                        <div className="winwall-art">
                          {img ? <img src={link} alt={t("Winning entry by {name}", { name: faces[e.address]?.name ?? short(e.address) })} loading="lazy" />
                            : <span className="winwall-quote">{(e.meta?.note ?? link ?? "").slice(0, 140) || t("Entry recorded on chain")}</span>}
                          <span className="winwall-rank">{winName(e.win!.rank, isBug)}</span>
                        </div>
                        <div className="winwall-foot">
                          <Identicon address={e.address} agent={e.submission.agent && !faces[e.address]?.avatar} size={30} src={faces[e.address]?.avatar} />
                          <Link href={`/u/${e.address}`}>{faces[e.address]?.name ?? short(e.address)}</Link>
                          <b>{usd(fromUnits(e.win!.amount))} USDC</b>
                        </div>
                        {link && !img && <a className="winwall-open" href={link} target="_blank" rel="noreferrer nofollow ugc">{link.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]} ↗</a>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {d.meta?.description && (
              <section className="block">
                <h2>{t("About this bounty")}</h2>
                <p>{d.meta.description}</p>
              </section>
            )}
            {d.meta && d.meta.requirements.length > 0 && (
              <section className="block">
                <h2>{t("What to deliver")}</h2>
                <ul className="ticks">{d.meta.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
                {d.meta.skills.length > 0 && (
                  <div className="row-foot">{d.meta.skills.map((s) => <span key={s} className="skill">{s}</span>)}</div>
                )}
              </section>
            )}
            {!d.meta && <p className="empty">{t("This bounty was posted without a brief on Lonca.")}</p>}
            <Questions bounty={d.id} sponsor={d.sponsor} sponsorName={d.sponsorName} initial={questions} names={names} />
              </>) },
              { id: "entries", label: t("Entries"), count: entries.length, body: (
            <section className="block">
              {sealedUntilClose && entries.length > 0 && <p className="note-chip" title={t("Each entry's hash is already on chain, and its content opens only if it matches.")}>🔒 {t("Hidden until {time}, so nobody can copy them", { time: when(d.deadline) })}</p>}
              {isBug && <p className="note-chip" title={t("Each report's hash and the ledger it landed in are public, which is enough to prove who found it first.")}>🔒 {d.meta?.sealKey ? t("Reports are encrypted to the sponsor's key; the hash proves who was first") : t("Reports stay private; the hash proves who was first")}</p>}
              {entries.length === 0 ? (
                <p className="empty">{t("No entries yet. The prize is already in escrow, so the first good entry has the field to itself.")}</p>
              ) : (
                <ol className="entries">
                  {entries.map((e, i) => (
                    <li key={e.address} className={e.submission.rejected ? "entry-rejected" : undefined}>
                      <Identicon address={e.address} agent={e.submission.agent && !faces[e.address]?.avatar} size={34} src={faces[e.address]?.avatar} />
                      <div className="entry-body">
                        <div className="entry-top">
                          <Link href={`/u/${e.address}`} className={faces[e.address]?.name ? undefined : "mono"}>{faces[e.address]?.name ?? short(e.address)}</Link>
                          {e.submission.agent && <span className="agents-ok"><AgentIcon /> {e.meta?.agentName ?? t("AI agent")}</span>}
                          {i === 0 && <span className="first">{t("First in")}</span>}
                        </div>
                        <div className="entry-meta">
                          <span title={t("Ledger {n}", { n: f.num(e.submission.ledger) })}>{f.relative(Number(e.submission.at))}</span>
                          <span className="mono hash" title={Buffer.from(e.submission.hash).toString("hex")}>
                            #{Buffer.from(e.submission.hash).toString("hex").slice(0, 10)}
                          </span>
                        </div>
                        {sealedUntilClose && <p className="entry-hidden">{t("Hidden until entries close")}</p>}
                        {!isBug && !sealedUntilClose && e.meta?.link && (
                          <a className="entry-link" href={e.meta.link} target="_blank" rel="noreferrer nofollow ugc">{e.meta.link.replace(/^https?:\/\//, "")}</a>
                        )}
                        {!isBug && !sealedUntilClose && pulls.get(e.address) && (() => {
                          const pr = pulls.get(e.address)!;
                          return <p className={`pr-tag pr-${pr.state}`}><GitHubIcon /> {t("{pr} by @{author}", { pr: `${pr.repo}#${pr.number}`, author: pr.author })} · {pr.state === "merged" ? t("merged") : pr.state === "open" ? t("open") : t("closed without merging")}</p>;
                        })()}
                        {!isBug && !sealedUntilClose && e.meta?.note && <p className="entry-note">{e.meta.note}</p>}
                      </div>
                      <div className="entry-state">
                        {e.win && <span className="won">{winName(e.win.rank, isBug)} · {usd(fromUnits(e.win.amount))} USDC</span>}
                        {e.submission.team?.length > 0 && <span className="team-tag" title={e.submission.team.map((m) => `${short(m.to)} ${m.bps / 100}%`).join(", ")}>{t("Team of {n}", { n: e.submission.team.length })}</span>}
                        {votingOpen && !e.submission.rejected && <Vote bounty={d.id} entrant={e.address} votes={votes} />}
                        {peoplesChoice === e.address && <span className="peoples">{t("People's choice")}</span>}
                        {e.submission.rejected && <span className="spam">{t("Marked as spam")}</span>}
                        {e.submission.disputed && <span className="appeal">{t("Appeal open")}</span>}
                        {!e.submission.rejected && e.submission.appealed && <span className="appeal-won">{t("Spam mark overturned")}</span>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
              ) },
              { id: "history", label: t("History"), count: history.length, body: (
            <Timeline history={history} deadline={d.deadline} judgeEnd={d.judgeEnd} open={open} names={names} />
              ) },
            ]} />
          </div>

          <aside className="detail-side">
            <section className="prize-card">
              <div className="prize-ticket">
                <div className="prize-ticket-face">
                  <span>{open ? t("Total prize, locked in the contract") : t("Total prize, paid by the contract")}</span>
                  <b>{usd(d.total)}<small>USDC</small></b>
                  <span>{d.prizes.length === 1 ? t("One winner takes it") : t("Split between {n} winners", { n: d.prizes.length })}</span>
                </div>
                <div className="prize-ticket-foot">
                  <a href="#enter">{open ? t("Enter") : t("Results")}</a>
                  <a href={expert("contract", d.escrow)} target="_blank" rel="noreferrer">{t("Escrow")} <span aria-hidden>↗</span></a>
                </div>
              </div>
              <ol className="ranks">
                {d.prizes.map((p, i) => (
                  <li key={i}><span>{isBug ? placeName(i, isBug) : t("{place} place", { place: placeName(i, isBug) })}</span><b>{d.quote ? `${f.fiat(d.quote.local[i], d.quote.currency)} · ` : ""}{usd(p)} USDC</b></li>
                ))}
              </ol>
              {history.some((e) => e.kind === "paid") && (
                <div className="payouts">
                  <h3>{t("Paid out")}</h3>
                  <ul>
                    {history.filter((e) => e.kind === "paid").map((e) => (
                      <li key={`${e.tx}${e.who}`}>
                        <Link href={`/u/${e.who}`}>{(e.who && faces[e.who]?.name) ?? short(e.who ?? "")}</Link>
                        {e.rank !== undefined && <span className="muted">{winName(e.rank, isBug)}</span>}
                        <a href={expert("tx", e.tx)} target="_blank" rel="noreferrer" title={t("Open the payment on stellar.expert")}>{usd(e.amount ?? 0)} USDC ↗</a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <dl className="facts">
                <div><dt><LockIcon /> {t("In escrow now")}</dt><dd>
                  <a className="inline-link" href={expert("contract", d.escrow)} target="_blank" rel="noreferrer" title={t("Read live from the USDC contract")}>
                    {held === null ? short(d.escrow) : `${usd(held)} USDC`}</a>
                  {open && held !== null && held + 0.0001 < d.total && <span className="spam"> {t("less than the prize")}</span>}
                </dd></div>
                {d.quote && <div title={t("Priced with Reflector's on-chain rate on {time}", { time: when(d.quote.at) })}><dt>{t("Set in")}</dt><dd>{t("{currency}, via Reflector", { currency: d.quote.currency })}</dd></div>}
                <div><dt>{t("Entries close")}</dt><dd>{when(d.deadline)}</dd></div>
                <div><dt>{t("Winners picked by")}</dt><dd>{when(d.judgeEnd)}</dd></div>
              </dl>
              <BountyActions
                id={d.id}
                sponsor={d.sponsor}
                phase={phase}
                ranks={d.prizes.length}
                deadline={d.deadline}
                judgeEnd={d.judgeEnd}
                isBug={isBug}
                sealKey={d.meta?.sealKey}
                disputes={d.disputes}
                entrants={entries.map((e) => ({
                  address: e.address, rejected: e.submission.rejected, agent: e.submission.agent,
                  disputed: Boolean(e.submission.disputed), appealed: Boolean(e.submission.appealed),
                  unpaid: d.status !== Status.Open && !e.submission.claimed,
                }))}
              />
            </section>
            <div className="mascot-card">
              <span className="mascot-card-tile" aria-hidden><img src="/mascot/still.png" alt="" width={58} height={90} /></span>
              <div>
                <b>{open ? t("The prize is already locked") : t("Paid by the contract")}</b>
                <p>{open ? t("Nobody can pull it back. Enter with a 1 USDC bond; you get it back unless your entry is spam.") : t("Every payment on this page is a Stellar transaction you can open.")}</p>
                <Link className="btn btn-ink btn-sm" href={open ? "/judge" : "/app"}>{open ? t("See how it works") : t("Find an open bounty")}</Link>
              </div>
            </div>
            <details className="embed">
              <summary>{t("Embed this bounty")}</summary>
              <p className="muted small">{t("A live badge for a README or an issue. It shows the locked prize and turns green when it pays out.")}</p>
              <img src={`/api/badge/${d.id}`} alt={t("Lonca bounty: {total} USDC", { total: usd(d.total) })} height={20} />
              <pre className="code"><code>{`[![lonca bounty](${origin}/api/badge/${d.id})](${origin}/b/${d.id})`}</code></pre>
              <p className="muted small">JSON: <a className="inline-link" href={`/api/bounties/${d.id}`}>/api/bounties/{d.id}</a></p>
            </details>
          </aside>
        </div>
      </main>
    </>
  );
}

function GitHubIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden fill="currentColor">
      <path d="M8 0a8 8 0 0 0-2.53 15.59c.4.07.55-.17.55-.38v-1.34c-2.23.48-2.7-1.07-2.7-1.07-.36-.92-.89-1.17-.89-1.17-.73-.5.06-.49.06-.49.8.06 1.23.83 1.23.83.72 1.22 1.87.87 2.33.66.07-.52.28-.87.5-1.07-1.78-.2-3.65-.89-3.65-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.28.82 2.15 0 3.07-1.87 3.75-3.66 3.95.29.25.54.73.54 1.48v2.2c0 .21.15.46.55.38A8 8 0 0 0 8 0Z" />
    </svg>
  );
}
