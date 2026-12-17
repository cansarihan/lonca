import Link from "next/link";
import { AgentIcon, Identicon, SponsorLogo } from "./bits";
import type { Entry } from "@/lib/server/board";
import { Status } from "@/lib/server/lonca";
import { KIND_LABEL, KIND_SLUG } from "@/lib/format";
import type { Format, T } from "@/lib/t";
import { BoardLink } from "./BoardLink";

/** Line drawings for the four branches, in the colour of the card they sit on. */
export function BranchArt({ kind, size = 104 }: { kind: number; size?: number }) {
  const common = { "aria-hidden": true, viewBox: "0 0 120 100", width: size, height: size * 0.83, fill: "none", stroke: "currentColor", strokeWidth: 2.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, className: "branch-art" };
  switch (kind) {
    case 0: return (
      <svg {...common}><rect x="44" y="10" width="26" height="46" rx="13" /><path d="M34 42 C 34 70, 80 70, 80 42" /><path d="M57 64 L57 84 M44 86 L70 86" /><path d="M90 30 C 96 38, 96 50, 90 58" /><path d="M100 22 C 110 36, 110 52, 100 66" /><path d="M24 30 C 18 38, 18 50, 24 58" /></svg>
    );
    case 1: return (
      <svg {...common}><path d="M14 80 C 34 18, 68 92, 104 26" /><rect x="10" y="76" width="8" height="8" /><rect x="100" y="22" width="8" height="8" /><path d="M34 38 L14 80 M84 70 L104 26" /><circle cx="34" cy="38" r="3" /><circle cx="84" cy="70" r="3" /><path d="M60 8 L72 26 L66 44 L54 44 L48 26 Z" /><path d="M60 8 L60 30" /><circle cx="60" cy="32" r="2.5" /></svg>
    );
    case 2: return (
      <svg {...common}><rect x="22" y="16" width="76" height="50" rx="5" /><path d="M12 76 L108 76 L100 66" /><path d="M20 66 L12 76" /><path d="M48 33 L39 41 L48 49" /><path d="M72 33 L81 41 L72 49" /><path d="M64 29 L56 53" /></svg>
    );
    default: return (
      <svg {...common}><ellipse cx="48" cy="58" rx="16" ry="22" /><circle cx="48" cy="30" r="8" /><path d="M44 23 L38 12 M52 23 L58 12" /><path d="M32 50 L18 44 M32 60 L16 60 M33 70 L20 78 M64 50 L74 46 M64 60 L72 60 M63 70 L70 76" /><path d="M48 38 L48 80" /><circle cx="88" cy="36" r="16" /><path d="M100 48 L112 62" /></svg>
    );
  }
}

const SEAL = "M95.0,50.0 L97.1,52.5 L98.1,55.1 L97.4,57.5 L95.4,59.6 L92.6,61.4 L90.0,63.0 L88.4,64.8 L88.1,67.0 L88.5,69.6 L89.0,72.5 L88.7,75.2 L87.2,77.1 L84.7,78.1 L81.6,78.4 L78.7,78.7 L76.6,79.5 L75.4,81.4 L74.9,84.3 L74.4,87.6 L73.4,90.5 L71.5,92.2 L69.0,92.7 L66.1,92.0 L63.3,91.0 L60.9,90.6 L58.8,91.4 L56.8,93.2 L54.8,95.5 L52.5,97.3 L50.0,97.8 L47.5,96.8 L45.3,94.5 L43.4,91.8 L41.6,89.6 L39.6,88.7 L37.3,89.1 L34.6,90.2 L31.7,91.1 L29.1,91.0 L27.1,89.6 L25.9,87.1 L25.1,84.3 L24.2,81.8 L22.7,80.3 L20.3,79.7 L17.1,79.6 L13.8,79.3 L11.1,78.2 L9.6,76.2 L9.5,73.4 L10.2,70.3 L11.0,67.4 L11.1,64.9 L10.0,63.0 L7.9,61.3 L5.6,59.4 L4.0,57.3 L3.7,54.9 L4.9,52.4 L7.0,50.0 L9.2,47.9 L10.5,45.9 L10.5,43.7 L9.3,41.3 L7.6,38.6 L6.3,35.8 L6.3,33.2 L7.7,31.2 L10.1,29.7 L12.8,28.5 L14.9,27.2 L16.0,25.3 L16.3,22.7 L16.2,19.5 L16.5,16.5 L17.7,14.1 L20.1,13.0 L23.2,13.1 L26.5,13.8 L29.4,14.2 L31.6,13.8 L33.2,12.3 L34.6,9.8 L36.1,7.3 L38.1,5.6 L40.5,5.3 L43.1,6.3 L45.6,8.0 L47.9,9.4 L50.0,9.8 L52.2,8.9 L54.5,7.0 L57.2,4.9 L59.9,3.6 L62.4,3.7 L64.5,5.4 L66.1,8.0 L67.5,10.7 L69.1,12.6 L71.1,13.4 L73.8,13.3 L76.8,13.1 L79.6,13.4 L81.6,14.9 L82.5,17.5 L82.5,20.7 L82.2,23.9 L82.3,26.5 L83.4,28.3 L85.7,29.4 L88.6,30.3 L91.4,31.6 L93.2,33.4 L93.7,35.8 L92.9,38.5 L91.7,41.1 L90.9,43.5 L91.2,45.7 L92.7,47.8 Z";

/** The prize as a wax seal: the amount is pressed into it, tilted a little so a list of them reads as stamped. */
export function Seal({ amount, unit = "USDC", tilt = 0, dim = false, size = 88, title }: { amount: string; unit?: string; tilt?: number; dim?: boolean; size?: number; title?: string }) {
  return (
    // The amount shrinks with its length so it always stays inside the wax (about 58% of the seal).
    <span className={`seal${dim ? " seal-dim" : ""}`} title={title} style={{ width: size, height: size, transform: `rotate(${tilt}deg)`, ["--seal-size" as string]: `${size}px`, ["--seal-fs" as string]: Math.min(0.216, 0.58 / (Math.max(amount.length, 3) * 0.62)).toFixed(3) }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden>
        <path d={SEAL} className="seal-wax" />
        <circle cx="50" cy="50" r="34" className="seal-ring" />
      </svg>
      <span className="seal-text"><b>{amount}</b><small>{unit}</small></span>
    </span>
  );
}

const TILT = [-7, 4, -3, 6, -5, 2, -6, 5, -2, 7, -4];

/** One work order: seal, sponsor, title, branch chip, entries, and the days left. */
/** An order on the board. `start` (when it was posted, from the contract's event) drives the time bar. */
export function OrderRow({ b, i, local, start, t, f }: { b: Entry; i: number; local: { rate: number; cur: string } | null; start?: number; t: T; f: Format }) {
  const now = Date.now() / 1000;
  const open = b.status === Status.Open;
  const ended = b.deadline < now;
  const days = Math.max(0, Math.ceil((b.deadline - now) / 86_400));
  // How much of the entry window has gone, 0 to 1; shown only while entries are open.
  const spent = open && !ended && start && b.deadline > start ? Math.min(1, Math.max(0, (now - start) / (b.deadline - start))) : null;
  const value = local ? b.total * local.rate : b.total;
  const amount = value >= 100_000 ? f.compact(value) : local ? f.fiat(value, local.cur).replace(/\s?[A-Z]{3}$/, "") : f.usd(b.total);
  return (
    <li>
      <Link href={`/b/${b.id}`} className={`order${open ? "" : " order-closed"}`}>
        <Seal amount={amount} title={local ? undefined : f.exact(b.total)} unit={local ? local.cur : "USDC"} tilt={TILT[i % TILT.length]} dim={!open} />
        <span className="order-body">
          <span className="order-sponsor"><SponsorLogo name={b.sponsorName} logo={b.verified} size={24} />{b.sponsorName}</span>
          <span className="order-title">{b.title}</span>
          <span className="order-tags">
            <span className={`dal-chip dal-${KIND_SLUG[b.kind]}`}>{t(KIND_LABEL[b.kind])}</span>
            {b.allowAgents && open && <span className="tag-line"><AgentIcon size={12} /> {t("Agents welcome")}</span>}
            {b.meta?.buildersOnly && <span className="tag-line">{t("Verified builders")}</span>}
            <span className="muted">{b.submissions === 1 ? t("{n} entry", { n: b.submissions }) : t("{n} entries", { n: b.submissions })}</span>
          </span>
        </span>
        <span className="order-due">
          {!open ? (
            <><b>{b.status === Status.Awarded ? t("Paid") : t("Split")}</b><small>{t("closed")}</small></>
          ) : ended ? (
            <><b>{t("Judging")}</b><small>{f.relative(b.judgeEnd)}</small></>
          ) : (
            <><b className={days <= 2 ? "due-hot" : undefined}>{days === 1 ? t("{n} day", { n: days }) : t("{n} days", { n: days })}</b><small>{t("left")}</small></>
          )}
          {spent !== null && <span className={`order-time${spent > 0.8 ? " hot" : ""}`} role="img" title={t("How much of the entry window has passed: {p}%", { p: Math.round(spent * 100) })} aria-label={t("How much of the entry window has passed: {p}%", { p: Math.round(spent * 100) })}><i style={{ width: `${Math.max(4, spent * 100)}%` }} /></span>}
        </span>
      </Link>
    </li>
  );
}

/** A branch card: the bounties of one kind, what is sealed in them, who is in, and the nearest deadline. */
export function BranchCard({ kind, board, active, href, faces, t, f }: { kind: number; board: Entry[]; active: boolean | null; href: string; faces: Record<string, { avatar?: string }>; t: T; f: Format }) {
  const now = Date.now() / 1000;
  const open = board.filter((b) => b.kind === kind && b.status === Status.Open && b.deadline > now);
  const sealed = open.reduce((a, b) => a + b.total, 0);
  const people = [...new Map(open.flatMap((b) => b.entrants).map((e) => [e.address, e])).values()];
  const nearest = open.length ? Math.max(0, Math.ceil((Math.min(...open.map((b) => b.deadline)) - now) / 86_400)) : null;
  const all = board.filter((b) => b.kind === kind).length;
  const filled = Math.min(5, Math.round((open.length / Math.max(1, all)) * 5));
  return (
    <BoardLink href={href} className={`branch dal-${KIND_SLUG[kind]}${active ? " is-on" : active === false ? " is-dim" : ""}`} aria-current={active ? "true" : undefined}>
      <BranchArt kind={kind} />
      <span className="branch-name">{t(KIND_LABEL[kind])}</span>
      <span className="branch-sum">{t("{n} open, {amount} USDC sealed", { n: open.length, amount: f.usd(sealed) })}</span>
      <span className="branch-bar-label"><span>{t("Still open")}</span><span>{open.length}/{all}</span></span>
      <span className="branch-bar" aria-hidden>{[0, 1, 2, 3, 4].map((i) => <span key={i} className={i < filled ? "on" : undefined} />)}</span>
      <span className="branch-foot">
        <span className="branch-faces">{people.slice(0, 3).map((p) => <Identicon key={p.address} address={p.address} agent={p.agent} size={30} src={p.agent ? undefined : faces[p.address]?.avatar} />)}</span>
        <span>{nearest === null ? t("Nothing open") : nearest === 0 ? t("Closes today") : nearest === 1 ? t("Nearest {n} day", { n: nearest }) : t("Nearest {n} days", { n: nearest })}</span>
      </span>
    </BoardLink>
  );
}
