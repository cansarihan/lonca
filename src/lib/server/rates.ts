/**
 * Every figure carries where it came from. Reflector is the on-chain reference;
 * Gaian is what a payout would actually settle at. Neither is ever substituted silently.
 */
import { lastPrice } from "./reflector";
import { Gaian } from "./gaian";
import { PRIZE_CURRENCIES } from "../currencies";

export type RateRow = {
  currency: string;
  country?: string;
  /** units of currency per 1 USD, from Reflector's on-chain feed */
  oracle: number | null;
  oracleAt: number | null;
  /** units of currency per 1 USDC, Gaian indicative payout rate */
  payout: number | null;
};

const ORACLE = PRIZE_CURRENCIES;

export async function loadRates(): Promise<{ rows: RateRow[]; goldUsdPerGram: number | null; errors: string[] }> {
  const errors: string[] = [];
  const [oracle, gold, payout] = await Promise.all([
    Promise.all(ORACLE.map((s) => lastPrice(s).catch((e) => (errors.push(String(e.message ?? e)), null)))),
    lastPrice("XAU").catch((e) => (errors.push(String(e.message ?? e)), null)),
    Gaian.rates().catch((e) => (errors.push(`gaian: ${e.message ?? e}`), [])),
  ]);
  const byCur = new Map<string, RateRow>();
  for (const p of oracle) if (p) byCur.set(p.symbol, { currency: p.symbol, oracle: 1 / p.usdPerUnit, oracleAt: p.timestamp, payout: null });
  for (const g of payout) {
    const row = byCur.get(g.fiatCurrency) ?? { currency: g.fiatCurrency, oracle: null, oracleAt: null, payout: null };
    row.country = g.country;
    row.payout = Number(g.exchangeRate);
    byCur.set(g.fiatCurrency, row);
  }
  const TROY_OUNCE_G = 31.1034768;
  return { rows: [...byCur.values()], goldUsdPerGram: gold ? gold.usdPerUnit / TROY_OUNCE_G : null, errors };
}
