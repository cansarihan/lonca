import Link from "next/link";
import { AgentIcon, Entrants, LockIcon, SponsorLogo } from "./bits";
import type { Entry } from "@/lib/server/board";
import { Status } from "@/lib/server/lonca";
import { expert, KIND_LABEL, KIND_SLUG } from "@/lib/format";
import { i18n } from "@/lib/server/lang";
import type { Format, T } from "@/lib/t";

export async function BountyRow({ b, local, faces }: { b: Entry; local: { rate: number; cur: string } | null; faces?: Record<string, { avatar?: string }> }) {
  const { t, f } = await i18n();
  const closed = b.status !== Status.Open;
  const now = Date.now() / 1000;
  const ended = b.deadline < now;
  const soon = !ended && b.deadline - now < 2 * 86_400;
  return (
    <li className={`row${closed ? " row-closed" : ""}`}>
      <SponsorLogo name={b.sponsorName} logo={b.verified} />
      <div className="row-body">
        <Link href={`/b/${b.id}`} className="row-title">{b.title}</Link>
        <div className="row-meta">
          <span className="row-sponsor">{b.sponsorName}</span>
          <span className={`kind kind-${KIND_SLUG[b.kind]}`}>{t(KIND_LABEL[b.kind])}</span>
          <span className={soon ? "due-soon" : undefined}>
            {closed ? (b.status === Status.Awarded ? t("Winners paid") : t("Split between entries")) : ended ? t("Judging") : t("Due {when}", { when: f.relative(b.deadline) })}
          </span>
          {b.allowAgents && !closed && <span className="agents-ok"><AgentIcon /> {t("Agents")}</span>}
        </div>
        <div className="row-foot">
          {b.entrants.length > 0 ? (
            <span className="row-entrants">
              <Entrants list={b.entrants} max={4} faces={faces} />
              {b.submissions === 1 ? t("{n} entry", { n: b.submissions }) : t("{n} entries", { n: b.submissions })}
            </span>
          ) : (
            <span className="row-entrants muted">{t("No entries yet")}</span>
          )}
          {b.meta?.skills.map((s) => <span key={s} className="skill">{s}</span>)}
        </div>
      </div>
      <div className="row-prize">
        <div className="prize" title={f.exact(b.total)}>{f.usd(b.total)}<span>USDC</span></div>
        {local && <div className="prize-local">≈ {f.fiat(b.total * local.rate, local.cur)}</div>}
        <Split prizes={b.prizes} t={t} f={f} />
        <a className="locked" href={expert("contract", b.escrow)} target="_blank" rel="noreferrer" title={t("Open the escrow on stellar.expert")}>
          <LockIcon /> {closed ? t("Released") : t("Locked")}
        </a>
      </div>
    </li>
  );
}

/** How the prize divides between ranks, as a bar the width of the prize column. */
function Split({ prizes, t, f }: { prizes: number[]; t: T; f: Format }) {
  const total = prizes.reduce((a, p) => a + p, 0);
  const ranks = [t("1st"), t("2nd"), t("3rd"), t("4th"), t("5th")];
  const label = prizes.map((p, i) => `${ranks[i]} ${f.usd(p)}`).join(", ");
  return (
    <div className="split" title={label} aria-label={label}>
      {prizes.map((p, i) => <span key={i} style={{ flexGrow: p / total }} data-rank={i} />)}
    </div>
  );
}

