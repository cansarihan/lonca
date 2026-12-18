/**
 * The one path every signed transaction takes: check it, and either submit it with
 * Lonca paying the fee, or, for a shared account still short of signatures, hold it
 * for its co-signers. After a submit, keep the off-chain details the chain committed to.
 */
import { Networks, Transaction, TransactionBuilder, FeeBumpTransaction } from "@stellar/stellar-sdk";
import { briefHash, cleanBounty, entryHash, explain, inspect, send, TxError, type NewBounty } from "./tx";
import { contractId, fromUnits } from "./lonca";
import { store } from "./store";
import { forget } from "./memo";
import { isOnboarding } from "./account";
import { controlOf, isSetup, isShared, propose, signedBy } from "./multisig";
import { claimAll } from "./keeper";
import { relay, SmartError } from "./smart";

export type Extra = { entry?: { link?: string; note?: string; agentName?: string }; bounty?: NewBounty; smart?: boolean };
export type Outcome =
  | { hash: string; id?: number }
  | { pending: string; have: number; need: number };

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/** Plain words for what a held transaction does, shown to co-signers before they sign. */
export function describe(method: string, args: unknown[], tx: Transaction): string {
  const rank = ["1st", "2nd", "3rd", "4th", "5th"];
  switch (method) {
    case "award": return `Pay the winners of bounty #${args[0]}: ${(args[1] as string[]).map((w, i) => `${rank[i]} ${short(w)}`).join(", ")}`;
    case "reject": return `Mark ${short(String(args[1]))} as spam on bounty #${args[0]}`;
    case "settle": return `Settle bounty #${args[0]}`;
    case "create_bounty": return `Post "${args[2]}" and lock ${(args[4] as bigint[]).map((p) => fromUnits(p)).reduce((a, b) => a + b, 0)} USDC`;
    case "withdraw": {
      const op = tx.operations[0] as { destination?: string; amount?: string };
      return `Send ${Number(op.amount)} USDC to ${short(String(op.destination))}${tx.memo.value ? ` with memo ${tx.memo.value}` : ""}`;
    }
    case "swap": return "Convert XLM to USDC on the Stellar DEX";
    case "trust": return "Add the USDC trustline";
    case "domain": return "Set the account's home domain";
    default: return method;
  }
}

/** Store what the chain committed to, then clear caches. */
async function after(sent: { hash: string; method: string; args: unknown[]; returned?: unknown }, extra: Extra): Promise<{ hash: string; id?: number }> {
  if (sent.method === "submit" && extra.entry) {
    // Keep the link only if it is what the chain committed to.
    const [id, submitter, hash] = sent.args as [bigint, string, Buffer];
    if (Buffer.from(hash).equals(entryHash(extra.entry.link, extra.entry.note))) {
      const { link, note, agentName } = extra.entry;
      await store.setSubmission(contractId(), id, submitter, { link, note, agentName: agentName?.slice(0, 40) });
    }
  }
  let id: number | undefined;
  if (sent.method === "create_bounty" && extra.bounty && sent.returned !== undefined) {
    // Keep the brief only if it is what the chain committed to.
    id = Number(sent.returned);
    const { brief, unlisted } = cleanBounty(extra.bounty);
    if (Buffer.from(sent.args[3] as Buffer).equals(briefHash(brief))) await store.setBounty(contractId(), id, { ...brief, unlisted });
  }
  if (["award", "award_places", "settle"].includes(sent.method)) {
    // The contract has recorded who is owed what; pay the winners before answering, the rest after.
    const bountyId = Number(sent.args[0]);
    forget("board", "activity", "detail");
    await claimAll(bountyId, { winnersOnly: true });
    void claimAll(bountyId).then(() => forget("board", "activity", "detail"));
  }
  if (sent.method !== "trust") forget("board", "activity", "detail");
  return { hash: sent.hash, id };
}

export async function submitSigned(xdr: string, extra: Extra = {}): Promise<Outcome> {
  if (extra.smart) {
    // A passkey smart wallet's call: its authorization entries are signed; Lonca's relay sends it.
    try {
      return await after(await relay(xdr), extra);
    } catch (e) {
      if (e instanceof SmartError && !/Error\(Contract/.test(e.message)) throw new TxError(e.message);
      throw new TxError(explain(e));
    }
  }
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  if (tx instanceof FeeBumpTransaction) throw new TxError("Send the inner transaction, not a fee-bump.");
  if (!isOnboarding(tx) && !isSetup(tx)) {
    const control = await controlOf(tx.source);
    if (control && isShared(control)) {
      const { method, args } = inspect(tx);
      const { weight } = signedBy(tx, control);
      if (weight < control.threshold) {
        const p = await propose(tx.source, xdr, describe(method, args, tx), extra as Record<string, unknown>);
        return { pending: p.id, have: weight, need: control.threshold };
      }
    }
  }
  return after(await send(xdr), extra);
}

/** Submit a held transaction once co-signers have added enough signatures. */
export async function submitHeld(xdr: string, extra: Extra) {
  return after(await send(xdr), extra);
}
