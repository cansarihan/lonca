/**
 * Reflector SEP-40 forex oracle on testnet (free "Pulse" tier, 5-minute resolution).
 * Base USD, 14 decimals. Feeds: EUR GBP CHF CAD MXN ARS BRL THB XAU.
 * Read by simulating `lastprice(Asset::Other(symbol))` — no signature, no fee.
 */
import { Account, BASE_FEE, Contract, Networks, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr } from "@stellar/stellar-sdk";

export const REFLECTOR_FX = process.env.REFLECTOR_FX_CONTRACT ?? "CCSSOHTBL3LEWUCBBEB5NJFC2OKFRC74OWEIJIZLRJBGAAU4VMU5NV4W";
export const REFLECTOR_SYMBOLS = ["EUR", "GBP", "CHF", "CAD", "MXN", "ARS", "BRL", "THB", "XAU"] as const;
const DECIMALS = 14;
/** Any funded-or-not account works as a simulation source. */
const SIM_SOURCE = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";

export type OraclePrice = { symbol: string; usdPerUnit: number; timestamp: number };

export async function lastPrice(symbol: string): Promise<OraclePrice | null> {
  const server = new rpc.Server(process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org");
  const asset = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol("Other"), nativeToScVal(symbol, { type: "symbol" })]);
  const tx = new TransactionBuilder(new Account(SIM_SOURCE, "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(REFLECTOR_FX).call("lastprice", asset))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) throw new Error(`reflector ${symbol}: simulation failed`);
  const v = scValToNative(sim.result.retval) as { price: bigint; timestamp: bigint } | null;
  if (!v) return null;
  return { symbol, usdPerUnit: Number(v.price) / 10 ** DECIMALS, timestamp: Number(v.timestamp) };
}
