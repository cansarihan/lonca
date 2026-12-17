/**
 * Per-client limits on what costs Lonca testnet XLM or USDC: opening accounts, the faucets and
 * fee-bumped submissions. Counted in memory per IP (Cloudflare's CF-Connecting-IP on the live site),
 * in fixed windows. A GitHub-verified account skips the daily faucet cap; it is still paid once.
 */
const windows = new Map<string, { start: number; n: number }>();

export const LIMITS = {
  onboard: { max: 20, ms: 60 * 60_000, say: "Too many new accounts from your network this hour." },
  drip: { max: 10, ms: 24 * 3600_000, say: "Your network has had its test USDC for today." },
  sponsor: { max: 5, ms: 24 * 3600_000, say: "Your network has had its 30 test USDC for today. Verify with GitHub to get yours." },
  adminLogin: { max: 8, ms: 15 * 60_000, say: "Too many sign-in attempts. Wait 15 minutes." },
  send: { max: 240, ms: 60 * 60_000, say: "Too many transactions from your network this hour." },
} as const;
export type LimitKind = keyof typeof LIMITS;

export class LimitError extends Error {}

export function clientIp(req: Request) {
  const h = req.headers;
  return h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "local";
}

/** Counts one use; throws LimitError once the window is full. */
export function take(kind: LimitKind, ip: string) {
  // Local regression runs fire dozens of onboardings from one address; never set in production.
  if (process.env.LONCA_NO_LIMITS === "1" && process.env.NODE_ENV !== "production") return;
  const { max, ms, say } = LIMITS[kind];
  const key = `${kind}:${ip}`;
  const now = Date.now();
  let w = windows.get(key);
  if (!w || now - w.start > ms) windows.set(key, (w = { start: now, n: 0 }));
  if (w.n >= max) throw new LimitError(say);
  w.n += 1;
  if (windows.size > 50_000) for (const [k, v] of windows) if (now - v.start > 24 * 3600_000) windows.delete(k);
}
