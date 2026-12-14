/**
 * An account's money movements in plain words, read from Horizon: classic payments,
 * swaps, and the USDC that Soroban calls moved (bonds, prizes, refunds).
 */
import { Keypair } from "@stellar/stellar-sdk";
import { contractId } from "./lonca";
import type { Entry } from "./board";

export type Transfer = {
  at: string;
  tx: string;
  dir: "in" | "out" | "swap";
  label: string;
  amount: number;
  asset: string;
  /** For a swap: what was paid for it. */
  paid?: { amount: number; asset: string };
  bounty?: { id: number; title: string };
};

type Rec = {
  type: string; created_at: string; transaction_hash: string; transaction_successful?: boolean;
  from?: string; to?: string; amount?: string; asset_type?: string; asset_code?: string;
  source_amount?: string; source_asset_type?: string; source_asset_code?: string;
  funder?: string; account?: string; starting_balance?: string;
  asset_balance_changes?: { asset_type: string; asset_code?: string; from: string; to: string; amount: string }[];
};

const FRIENDBOT = "GAIH3ULLFQ4DGSECF2AR555KZ4KNDGEKN4AFI4SU2M7B43MGK3QJZNSR";
const code = (t?: string, c?: string) => (t === "native" ? "XLM" : c ?? "?");

export async function loadTransfers(address: string, board: Entry[], limit = 60): Promise<Transfer[]> {
  const url = `${process.env.STELLAR_HORIZON_URL ?? "https://horizon-testnet.stellar.org"}/accounts/${address}/payments?order=desc&limit=${limit}`;
  const r = await fetch(url, { cache: "no-store" });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`horizon ${r.status}`);
  const recs = ((await r.json())._embedded?.records ?? []) as Rec[];

  const lonca = new Set([contractId(), process.env.LONCA_DEMO_CONTRACT_ID].filter(Boolean) as string[]);
  const escrows = new Map(board.map((b) => [b.escrow, { id: b.id, title: b.title }]));
  const platform = process.env.PLATFORM_SECRET ? Keypair.fromSecret(process.env.PLATFORM_SECRET).publicKey() : "";
  const out: Transfer[] = [];

  for (const x of recs) {
    if (x.transaction_successful === false) continue;
    const base = { at: x.created_at, tx: x.transaction_hash };
    switch (x.type) {
      case "create_account":
        if (x.account === address) out.push({ ...base, dir: "in", amount: Number(x.starting_balance), asset: "XLM",
          label: x.funder === FRIENDBOT ? "Testnet XLM from friendbot" : x.funder === platform ? "Account opened by Lonca" : "Account opened" });
        break;
      case "payment": {
        const asset = code(x.asset_type, x.asset_code);
        const dir = x.to === address ? "in" : "out";
        const other = dir === "in" ? x.from : x.to;
        out.push({ ...base, dir, amount: Number(x.amount), asset,
          label: other === platform ? (dir === "in" ? `Test ${asset} from Lonca` : "Sent to Lonca") : dir === "in" ? "Received" : "Sent" });
        break;
      }
      case "path_payment_strict_receive":
      case "path_payment_strict_send":
        if (x.from === address && x.to === address) {
          out.push({ ...base, dir: "swap", amount: Number(x.amount), asset: code(x.asset_type, x.asset_code),
            paid: { amount: Number(x.source_amount), asset: code(x.source_asset_type, x.source_asset_code) },
            label: `Swapped ${code(x.source_asset_type, x.source_asset_code)} on the Stellar DEX` });
        } else {
          const dir = x.to === address ? "in" : "out";
          out.push({ ...base, dir, amount: Number(x.amount), asset: code(x.asset_type, x.asset_code), label: dir === "in" ? "Received" : "Sent" });
        }
        break;
      case "invoke_host_function":
        for (const c of x.asset_balance_changes ?? []) {
          if (c.from !== address && c.to !== address) continue;
          const asset = code(c.asset_type, c.asset_code);
          const dir = c.to === address ? "in" : "out";
          const other = dir === "in" ? c.from : c.to;
          const bounty = escrows.get(other);
          const label = bounty
            ? dir === "out" ? "Prize locked in escrow" : "Prize paid"
            : lonca.has(other)
              ? dir === "out" ? "Entry bond" : "Bond returned"
              : dir === "in" ? "Received from a contract" : "Paid to a contract";
          out.push({ ...base, dir, amount: Number(c.amount), asset, label, bounty });
        }
        break;
    }
  }
  return out;
}
