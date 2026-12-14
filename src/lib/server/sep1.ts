/**
 * Sponsor verification through SEP-1. A sponsor sets `home_domain` on their Stellar
 * account and publishes https://<domain>/.well-known/stellar.toml listing that account
 * in ACCOUNTS. Both sides must agree: the account names the domain, the domain names
 * the account. Only then does Lonca show the domain and the organization's logo.
 */
import { horizon } from "./testnet";
import { memo } from "./memo";

export type Verified = { domain: string; name?: string; logo?: string };

const HOST = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** A public DNS name only: no IPs, no localhost, no ports, so this can't be pointed at internal hosts. */
export function isPublicDomain(d: string) {
  return HOST.test(d) && !d.endsWith(".local") && !d.endsWith(".localhost") && !d.endsWith(".internal");
}

/** The few SEP-1 fields Lonca reads. Not a full TOML parser; unknown lines are ignored. */
export function parseToml(text: string) {
  let section = "";
  const out: { accounts: string[]; name?: string; logo?: string } = { accounts: [] };
  const str = (v: string) => v.trim().replace(/^"(.*)"$/, "$1");
  const acc = text.match(/^\s*ACCOUNTS\s*=\s*\[([\s\S]*?)\]/m);
  if (acc) out.accounts = [...acc[1].matchAll(/"(G[A-Z2-7]{55})"/g)].map((m) => m[1]);
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    const sec = line.match(/^\[\[?([A-Za-z_.]+)\]\]?$/);
    if (sec) { section = sec[1]; continue; }
    const kv = line.match(/^([A-Z_]+)\s*=\s*(".*")$/);
    if (!kv || section !== "DOCUMENTATION") continue;
    if (kv[1] === "ORG_NAME") out.name ??= str(kv[2]).slice(0, 60);
    if (kv[1] === "ORG_LOGO") out.logo ??= str(kv[2]);
  }
  return out;
}

async function fetchToml(domain: string): Promise<string> {
  const r = await fetch(`https://${domain}/.well-known/stellar.toml`, { redirect: "error", signal: AbortSignal.timeout(5000), cache: "no-store" });
  if (!r.ok) throw new Error(`stellar.toml returned ${r.status}`);
  const len = Number(r.headers.get("content-length") ?? 0);
  if (len > 100_000) throw new Error("stellar.toml is too large");
  const text = await r.text();
  if (text.length > 100_000) throw new Error("stellar.toml is too large");
  return text;
}

/** Why an account is or isn't verified, for the account page. */
export async function check(address: string): Promise<{ ok: true; v: Verified } | { ok: false; domain?: string; reason: string }> {
  let domain: string | undefined;
  try {
    domain = ((await horizon().loadAccount(address)) as { home_domain?: string }).home_domain?.toLowerCase();
  } catch {
    return { ok: false, reason: "This account doesn't exist yet." };
  }
  if (!domain) return { ok: false, reason: "The account has no home domain set." };
  if (!isPublicDomain(domain)) return { ok: false, domain, reason: "The home domain isn't a public domain name." };
  let toml;
  try {
    toml = parseToml(await fetchToml(domain));
  } catch (e) {
    return { ok: false, domain, reason: `Couldn't read https://${domain}/.well-known/stellar.toml (${e instanceof Error ? e.message : "error"}).` };
  }
  if (!toml.accounts.includes(address)) return { ok: false, domain, reason: "stellar.toml doesn't list this account in ACCOUNTS." };
  const logo = toml.logo && /^https:\/\/[^\s"']+$/.test(toml.logo) ? toml.logo : undefined;
  return { ok: true, v: { domain, name: toml.name, logo } };
}

/** Cached for an hour per account; failures cache too, for ten minutes, so a slow domain can't stall the board. */
export function verifiedSponsor(address: string): Promise<Verified | undefined> {
  return memo(`sep1:${address}`, 3600, async () => {
    const r = await check(address).catch(() => null);
    return r?.ok ? r.v : undefined;
  });
}
