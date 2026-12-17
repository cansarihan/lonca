"use client";
/** Small pieces shared by the board and bounty pages. */
import { useT } from "./LangProvider";

/** A stable two-tone disc derived from a Stellar address, so the same account always looks the same. */
export function Identicon({ address, agent = false, size = 24, src }: { address: string; agent?: boolean; size?: number; src?: string }) {
  const { t } = useT();
  if (src) return <img className="ident ident-img" src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  let h = 0;
  for (const ch of address) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  const hue2 = (hue + 40 + ((h >> 9) % 80)) % 360;
  const angle = (h >> 3) % 360;
  if (agent) {
    return (
      <span className="ident ident-agent" style={{ width: size, height: size }} title={t("AI agent")}>
        <AgentIcon size={size * 0.6} />
      </span>
    );
  }
  return (
    <span
      className="ident"
      style={{ width: size, height: size, background: `linear-gradient(${angle}deg, hsl(${hue} 70% 62%), hsl(${hue2} 75% 45%))` }}
      aria-hidden
    />
  );
}

export function Entrants({ list, max = 5, faces }: { list: { address: string; agent: boolean }[]; max?: number; faces?: Record<string, { avatar?: string }> }) {
  const shown = list.slice(0, max);
  return (
    <span className="entrants" aria-hidden>
      {shown.map((e) => <Identicon key={e.address} address={e.address} agent={e.agent} size={22} src={e.agent ? undefined : faces?.[e.address]?.avatar} />)}
      {list.length > max && <span className="ident ident-more">+{list.length - max}</span>}
    </span>
  );
}

/** A sponsor's logo only when Lonca verified the address; otherwise their initial. */
export function SponsorLogo({ name, logo, size = 52 }: { name: string; logo?: string; size?: number }) {
  if (logo) return <img className="avatar" src={logo} alt="" width={size} height={size} referrerPolicy="no-referrer" />;
  return (
    <span className="avatar avatar-initial" style={{ width: size, height: size }} aria-hidden>
      {name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase()}
    </span>
  );
}

export function AgentIcon({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden className="icon">
      <rect x="2.5" y="4.5" width="11" height="9" rx="3" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5V2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="6" cy="9" r="1.1" fill="currentColor" />
      <circle cx="10" cy="9" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden className="icon">
      <rect x="3" y="7" width="10" height="7" rx="2" fill="currentColor" />
      <path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
