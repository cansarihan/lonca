/** Live checks for /status: every dependency Lonca needs, timed, each with what it found. */
import { Horizon, rpc } from "@stellar/stellar-sdk";
import { contractId, read, RPC_URL } from "./lonca";
import { platform } from "./platform";
import { Gaian } from "./gaian";
import { lastPrice } from "./reflector";
import { loadEvents } from "./board";

export type Check = { name: string; ok: boolean; detail: string; ms: number; warn?: boolean };

async function timed(name: string, f: () => Promise<{ detail: string; warn?: boolean }>): Promise<Check> {
  const t = Date.now();
  try {
    const r = await Promise.race([f(), new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timed out after 8 s")), 8000))]);
    return { name, ok: true, ms: Date.now() - t, ...r };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - t, detail: e instanceof Error ? e.message : String(e) };
  }
}

const HORIZON = "https://horizon-testnet.stellar.org";
const ago = (s: number) => (s < 90 ? `${Math.round(s)} s ago` : s < 5400 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`);

export async function runChecks(): Promise<Check[]> {
  return Promise.all([
    timed("Soroban RPC", async () => {
      const l = await new rpc.Server(RPC_URL).getLatestLedger();
      return { detail: `ledger ${l.sequence.toLocaleString("en-US")}` };
    }),
    timed("Horizon", async () => {
      const r = await fetch(`${HORIZON}/fee_stats`, { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      return { detail: `last ledger ${Number(j.last_ledger).toLocaleString("en-US")}, base fee ${j.last_ledger_base_fee} stroops` };
    }),
    timed("Lonca contract", async () => {
      const n = await read<bigint>("count");
      return { detail: `${contractId().slice(0, 4)}…${contractId().slice(-4)} answers; ${Number(n)} bounties created` };
    }),
    timed("Reflector FX oracle", async () => {
      const p = await lastPrice("BRL");
      if (!p) throw new Error("no BRL price");
      const age = Date.now() / 1000 - p.timestamp;
      return { detail: `BRL ${(1 / p.usdPerUnit).toFixed(4)} per USD, updated ${ago(age)}`, warn: age > 1800 };
    }),
    timed("Platform account", async () => {
      const a = await new Horizon.Server(HORIZON).loadAccount(platform().publicKey());
      const bal = (code: string) => Number(a.balances.find((b) => (code === "XLM" ? b.asset_type === "native" : "asset_code" in b && b.asset_code === code))?.balance ?? 0);
      const xlm = bal("XLM"), usdc = bal("USDC");
      return { detail: `${Math.round(xlm).toLocaleString("en-US")} XLM for fees and reserves, ${Math.round(usdc)} test USDC to hand out`, warn: xlm < 200 || usdc < 50 };
    }),
    timed("Gaian", async () => {
      const r = await Gaian.rates();
      return { detail: `${r.length} payout currencies quoted` };
    }),
    timed("Event archive", async () => {
      const ev = await loadEvents();
      const last = ev.at(-1);
      return { detail: last ? `${ev.length} events kept, newest ${ago(Date.now() / 1000 - last.at)}` : "no events yet" };
    }),
  ]);
}
