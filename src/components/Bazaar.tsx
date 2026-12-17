"use client";
import { BranchArt } from "./guild";
import { Identicon } from "./bits";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

const SLUG = ["content", "design", "code", "bug"];
const BRANCH = ["Content", "Design", "Code", "Bug bounty"];

export type Stall = { id: string; name: string; blurb: string; kind: number; links: string[]; backers: string[]; featuredUntil?: number; sample?: boolean };
type Faces = Record<string, { name?: string; avatar?: string }>;

const left = (t: T, at: number) => {
  const s = at - Date.now() / 1000;
  if (s <= 0) return t("closing");
  if (s < 86400) return t("{h}h left", { h: Math.max(1, Math.floor(s / 3600)) });
  return t("{d}d left", { d: Math.floor(s / 86400) });
};

/** Kind of a profile link, from its host: shown as a labelled chip so people see where it goes. Pass `label` through t() to show it ("Website" is translated, brand names stay). */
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
/** Leans a stall a few degrees toward the pointer; flat again when it leaves. */
function tilt(e: React.PointerEvent<HTMLElement>) {
  if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const r = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  e.currentTarget.style.setProperty("--ry", `${(x * 10).toFixed(2)}deg`);
  e.currentTarget.style.setProperty("--rx", `${(-y * 8).toFixed(2)}deg`);
}
function untilt(e: React.PointerEvent<HTMLElement>) {
  e.currentTarget.style.removeProperty("--ry");
  e.currentTarget.style.removeProperty("--rx");
}

/**
 * The top of the Forum: a small market with a fixed number of stalls. Builders rent a stall
 * for a day with points earned by backing others; it costs no money. Empty stalls stay visible
 * as ghosts, so it's clear the space is open.
 */
export function Bazaar({ stalls, count, cost, faces, onOpen, onRent }: {
  stalls: Stall[]; count: number; cost: number; faces: Faces; onOpen: (id: string) => void; onRent: () => void;
}) {
  const { t } = useT();
  const slots: (Stall | null)[] = Array.from({ length: count }, (_, i) => stalls[i] ?? null);
  // The longest-rented stall stands in the middle, raised.
  const order = count === 3 ? [slots[1], slots[0], slots[2]] : slots;
  return (
    <section className="bazaar" aria-labelledby="bz-title">
      <div className="bz-head">
        <h1 id="bz-title">{t("The builders' bazaar")}</h1>
        <p>{t("Share your project, back other builders and earn points. Spend them on a stall up here. No money changes hands.")}</p>
        <div className="bz-actions">
          <button type="button" className="btn btn-gold" onClick={onRent}>{t("Rent a stall · {n} points a day", { n: cost })}</button>
          <a href="#projects" className="btn btn-ghost">{t("Browse projects")}</a>
        </div>
      </div>
      <div className="bz-scene" aria-label={t("{n} of {count} stalls taken", { n: stalls.length, count })}>
        <div className="bz-row">
          {order.map((s, i) => {
            const pos = count === 3 ? ["side", "mid", "side"][i] : "mid";
            if (!s) {
              return (
                <button type="button" key={`free-${i}`} className={`stall stall-${pos} stall-free`} onClick={onRent} onPointerMove={tilt} onPointerLeave={untilt}>
                  <span className="stall-awning"><span className="ghost ghost-art" aria-hidden /></span>
                  <span className="stall-body">
                    <span className="ghost ghost-line w70" aria-hidden />
                    <span className="ghost ghost-line w90" aria-hidden />
                    <span className="ghost ghost-line w60" aria-hidden />
                    <span className="stall-free-cta"><b>+</b> {t("This stall is free")}<small>{t("{n} points rents it for a day", { n: cost })}</small></span>
                  </span>
                </button>
              );
            }
            return (
              <button type="button" key={s.id} className={`stall stall-${pos} dal-${SLUG[s.kind]}`} onClick={() => onOpen(s.id)} onPointerMove={tilt} onPointerLeave={untilt}>
                <span className="stall-awning">
                  <span className="stall-pills"><span className="stall-tag">{t(BRANCH[s.kind])}</span>{s.featuredUntil && <span className="stall-time">{left(t, s.featuredUntil)}</span>}</span>
                  <span className="stall-art" aria-hidden><BranchArt kind={s.kind} size={74} /></span>
                </span>
                <span className="stall-body">
                  <span className="stall-name">{s.name}{s.sample && <span className="sample-tag" title={t("Made-up project to show how the bazaar works; its links are not real.")}>{t("Example")}</span>}</span>
                  <span className="stall-blurb">{s.blurb}</span>
                  {s.links.length > 0 && <span className="stall-socials">{s.links.slice(0, 3).map((l) => <span key={l}>{t(socialOf(l).label)}</span>)}</span>}
                  <span className="stall-foot">
                    <span className="stall-backers">{s.backers.slice(0, 3).map((a) => <Identicon key={a} address={a} size={22} src={faces[a]?.avatar} />)}</span>
                    <span>{s.backers.length === 1 ? t("1 backer") : t("{n} backers", { n: s.backers.length })}</span>
                    <span className="stall-open">{t("Visit")}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="bz-floor" aria-hidden />
      </div>
    </section>
  );
}
