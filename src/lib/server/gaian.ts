/**
 * Gaian v2 client. Server only: every request is HMAC-signed with the secret.
 * Signature = base64url(HMAC_SHA256(secret, key+METHOD+path+query+canonicalBody+ts)), padding kept.
 */
import crypto from "node:crypto";

const env = () => {
  const { GAIAN_BASE_URL: base = "https://api.gaian.network", GAIAN_API_KEY: key, GAIAN_API_SECRET: secret } = process.env;
  if (!key || !secret) throw new Error("GAIAN_API_KEY / GAIAN_API_SECRET are not set");
  return { base, key, secret };
};

/** Top-level keys sorted, compact — the gateway re-canonicalises and must get the same bytes. */
function canonical(payload?: Record<string, unknown>) {
  if (!payload) return "";
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(payload).sort()) sorted[k] = payload[k];
  return JSON.stringify(sorted);
}

export class GaianError extends Error {
  constructor(public status: number, public code: string | undefined, message: string) {
    super(message);
  }
}

async function gaian<T>(method: "GET" | "POST", path: string, query = "", payload?: Record<string, unknown>): Promise<T> {
  const { base, key, secret } = env();
  const body = canonical(payload);
  const ts = Math.floor(Date.now() / 1000).toString();
  const signature = crypto.createHmac("sha256", secret).update(key + method + path + query + body + ts)
    .digest("base64").replace(/\+/g, "-").replace(/\//g, "_");
  const res = await fetch(base + path + (query ? `?${query}` : ""), {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Gaian-Key": key,
      "X-Gaian-Signature": signature,
      "X-Gaian-Timestamp": ts,
      "X-Request-ID": crypto.randomUUID(),
    },
    body: body || undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    throw new GaianError(res.status, json?.error?.code, json?.error?.message ?? json?.message ?? `Gaian ${res.status}`);
  }
  return json.data as T;
}

export type GaianRate = { country: string; fiatCurrency: string; exchangeRate: string; capturedAt: string };

export const Gaian = {
  STELLAR_CHAIN_ID: 148,
  rates: () => gaian<{ rates: GaianRate[] }>("GET", "/api/v2/exchange-rate").then((d) => d.rates),
  parseQr: (qrString: string) => gaian<Record<string, unknown>>("POST", "/api/v2/parseQr", "", { qrString }),
};
