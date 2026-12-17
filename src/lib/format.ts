export const KIND_LABEL = ["Content", "Design", "Code", "Bug bounty"] as const;
export const KIND_SLUG = ["content", "design", "code", "bug"] as const;

/** English-only formatting, kept for the admin desk and image routes; pages use `f.usd` from i18n. */
export function usd(n: number) {
  const r = Math.round(n * 100) / 100;
  return r.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(r) ? 0 : 2, maximumFractionDigits: 2 });
}

export function fiat(n: number, cur: string) {
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 0 })} ${cur}`;
}

/** "in 6d", "in 5h", "2h ago". */
export function relative(unix: number, now = Date.now() / 1000) {
  const d = unix - now;
  const a = Math.abs(d);
  const v = a < 3600 ? `${Math.max(1, Math.round(a / 60))}m` : a < 86_400 ? `${Math.round(a / 3600)}h` : `${Math.round(a / 86_400)}d`;
  return d >= 0 ? `in ${v}` : `${v} ago`;
}

export const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
export const expert = (kind: "contract" | "tx" | "account", id: string) =>
  `https://stellar.expert/explorer/testnet/${kind}/${id}`;

/** Guild rank from paid wins: Apprentice, then Journeyman after the first, Master from five. */
export function rankOf(wins: number) {
  return wins >= 5 ? "Master" : wins >= 1 ? "Journeyman" : "Apprentice";
}
