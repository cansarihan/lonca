import Link from "next/link";
import { AgentIcon, Entrants, LockIcon, SponsorLogo } from "./bits";
import type { Entry } from "@/lib/server/board";
import { Status } from "@/lib/server/lonca";
import { expert, fiat, KIND_LABEL, KIND_SLUG, relative, usd } from "@/lib/format";

export function BountyRow({ b, local, faces }: { b: Entry; local: { rate: number; cur: string } | null; faces?: Record<string, { avatar?: string }> }) {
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
          <span className={`kind kind-${KIND_SLUG[b.kind]}`}>{KIND_LABEL[b.kind]}</span>
          <span className={soon ? "due-soon" : undefined}>
            {closed ? (b.status === Status.Awarded ? "Winners paid" : "Split between entries") : ended ? "Judging" : `Due ${relative(b.deadline)}`}
          </span>
          {b.allowAgents && !closed && <span className="agents-ok"><AgentIcon /> Agents</span>}
        </div>
        <div className="row-foot">
          {b.entrants.length > 0 ? (
            <span className="row-entrants">
              <Entrants list={b.entrants} max={4} faces={faces} />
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

