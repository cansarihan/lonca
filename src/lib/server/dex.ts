/** Stellar DEX quotes: how much XLM buys an exact USDC amount right now. */
import { Asset } from "@stellar/stellar-sdk";
import { USDC, horizon } from "./testnet";

export type Quote = { usdc: number; xlm: number; sendMax: string; path: Asset[] };

/** Best strict-receive path from XLM to `usdc` USDC, with 3% slippage room in sendMax. */
export async function quoteXlmForUsdc(usdc: number): Promise<Quote> {
  if (!(usdc > 0 && usdc <= 1000)) throw new Error("Quote between 0 and 1,000 USDC.");
  const res = await horizon().strictReceivePaths([Asset.native()], USDC, usdc.toFixed(7)).call();
  const best = res.records.sort((a, b) => Number(a.source_amount) - Number(b.source_amount))[0];
  if (!best) throw new Error("The DEX has no XLM to USDC liquidity right now.");
  const xlm = Number(best.source_amount);
  const path = best.path.map((p) => (p.asset_type === "native" ? Asset.native() : new Asset(p.asset_code!, p.asset_issuer!)));
  return { usdc, xlm, sendMax: (xlm * 1.03).toFixed(7), path };
}
