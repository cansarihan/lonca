"use client";
import { BranchArt } from "./guild";
import { Identicon } from "./bits";

const SLUG = ["content", "design", "code", "bug"];
const BRANCH = ["Content", "Design", "Code", "Bug bounty"];

export type Stall = { id: string; name: string; blurb: string; kind: number; links: string[]; backers: string[]; featuredUntil?: number };
type Faces = Record<string, { name?: string; avatar?: string }>;

const left = (t: number) => {
  const s = t - Date.now() / 1000;
  if (s <= 0) return "closing";
  if (s < 86400) return `${Math.max(1, Math.floor(s / 3600))}h left`;
  return `${Math.floor(s / 86400)}d left`;
};

/** Kind of a profile link, from its host: shown as a labelled chip so people see where it goes. */
export function socialOf(url: string): { label: string; host: string } {
  let h = url;
  try { h = new URL(url).hostname.replace(/^www\./, ""); } catch { /* shown as written */ }
  const label = /(^|\.)(x|twitter)\.com$/.test(h) ? "X" : /github\.com$/.test(h) ? "GitHub" : /discord\.(gg|com)$/.test(h) ? "Discord"
    : /^t\.me$|telegram\.(me|org)$/.test(h) ? "Telegram" : /youtube\.com$|youtu\.be$/.test(h) ? "YouTube" : /linkedin\.com$/.test(h) ? "LinkedIn" : "Website";
  return { label, host: h };
}

/**
 * The top of the Forum: a small 3D market with a fixed number of stalls. Builders rent a stall
 * for a day with points earned by backing others; it costs no money. Empty stalls stay visible
 * as ghosts, so it's clear the space is open.
 */
export function Bazaar({ stalls, count, cost, faces, onOpen, onRent }: {
  stalls: Stall[]; count: number; cost: number; faces: Faces; onOpen: (id: string) => void; onRent: () => void;
}) {
  const slots: (Stall | null)[] = Array.from({ length: count }, (_, i) => stalls[i] ?? null);
  // The busiest stall stands in the middle.
  const order = count === 3 ? [slots[1], slots[0], slots[2]] : slots;
  return (
    <section className="bazaar" aria-labelledby="bz-title">
      <div className="bz-head">
        <h1 id="bz-title">The builders&apos; bazaar</h1>
        <p>Share your project, back other builders and earn points. Spend them on a stall up here. No money changes hands.</p>
        <div className="bz-actions">
          <button type="button" className="btn btn-gold" onClick={onRent}>Rent a stall · {cost} points a day</button>
          <a href="#projects" className="btn btn-ghost">Browse projects</a>
        </div>
      </div>
      <div className="bz-scene" aria-label={`${stalls.length} of ${count} stalls taken`}>
        <div className="bz-floor" aria-hidden />
        <div className="bz-row">
          {order.map((s, i) => {
            const pos = count === 3 ? ["left", "mid", "right"][i] : "mid";
            if (!s) {
              return (
                <button type="button" key={`free-${i}`} className={`stall stall-${pos} stall-free`} onClick={onRent}>
                  <span className="stall-awning" aria-hidden />
                  <span className="stall-board">
                    <span className="ghost ghost-art" aria-hidden />
                    <span className="ghost ghost-line w70" aria-hidden />
                    <span className="ghost ghost-line w90" aria-hidden />
                    <span className="stall-free-cta">This stall is free<small>{cost} points rents it for a day</small></span>
                  </span>
                  <span className="stall-counter" aria-hidden />
                </button>
              );
            }
            return (
              <button type="button" key={s.id} className={`stall stall-${pos} dal-${SLUG[s.kind]}`} onClick={() => onOpen(s.id)}>
                <span className="stall-awning" aria-hidden />
                <span className="stall-board">
                  <span className="stall-top"><span className="stall-tag">{BRANCH[s.kind]}</span>{s.featuredUntil && <span className="stall-time">{left(s.featuredUntil)}</span>}</span>
                  <span className="stall-art" aria-hidden><BranchArt kind={s.kind} size={64} /></span>
                  <span className="stall-name">{s.name}</span>
                  <span className="stall-blurb">{s.blurb}</span>
                  <span className="stall-foot">
                    <span className="stall-backers">{s.backers.slice(0, 3).map((a) => <Identicon key={a} address={a} size={20} src={faces[a]?.avatar} />)}</span>
                    {s.backers.length} {s.backers.length === 1 ? "backer" : "backers"}
                    {s.links.length > 0 && <span className="stall-socials">{s.links.slice(0, 3).map((l) => socialOf(l).label).join(" · ")}</span>}
                  </span>
                </span>
                <span className="stall-counter" aria-hidden />
              </button>
            );
          })}
        </div>
        <img src="/mascot/still.png" alt="" className="bz-mascot" width={70} height={100} aria-hidden />
      </div>
    </section>
  );
}
