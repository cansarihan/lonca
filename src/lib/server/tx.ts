/**
 * Transactions a person signs in their own wallet.
 *
 * The server builds and simulates the call with the person's address as the
 * source, so `require_auth` on that address is satisfied by their envelope
 * signature (Freighter or a Cavos control key). After they sign, the platform
 * wraps it in a fee-bump and pays the fee. Before paying it checks the inner
 * transaction is one of ours: a single call to the Lonca contract, or a USDC
 * trustline. Anything else is refused, so the fee account can't be drained by
 * arbitrary transactions.
 */
import { createHash } from "node:crypto";
import {
  Address, BASE_FEE, FeeBumpTransaction, Operation, StrKey, Transaction, TransactionBuilder, contract, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { NETWORK, RPC_URL, contractId, type LoncaClient } from "./lonca";
import { USDC, horizon } from "./testnet";
import { feeBumpAndSubmit } from "./platform";
import { memo } from "./memo";

export type Action =
  | { kind: "submit"; id: number; link?: string; note?: string; agent?: boolean }
  | { kind: "award"; id: number; winners: string[] }
  | { kind: "reject"; id: number; submitter: string }
  | { kind: "settle"; id: number }
  | { kind: "trust" };

const METHODS = new Set(["submit", "award", "reject", "settle"]);

export class TxError extends Error {}

export const isAccount = (a: unknown): a is string => typeof a === "string" && StrKey.isValidEd25519PublicKey(a);

/** What a submission commits to on chain. The link and note stay off chain; anyone holding them can check the hash. */
export function entryHash(link = "", note = "") {
  return createHash("sha256").update(JSON.stringify({ link, note })).digest();
}

/** Same spec for every caller; only the source differs. */
async function clientFor(source: string): Promise<LoncaClient> {
  const base = await memo("spec", 3600, () =>
    contract.Client.from({ contractId: contractId(), networkPassphrase: NETWORK, rpcUrl: RPC_URL }),
  );
  return new contract.Client(base.spec, {
    contractId: contractId(), networkPassphrase: NETWORK, rpcUrl: RPC_URL, publicKey: source,
  }) as LoncaClient;
}

function checkUrl(link: string) {
  let u: URL;
  try { u = new URL(link); } catch { throw new TxError("The link isn't a valid URL."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new TxError("The link must start with https://");
  if (link.length > 500) throw new TxError("The link is too long.");
}

/** Build the unsigned transaction for `source` to sign. Simulation errors surface as contract error names. */
export async function build(source: string, a: Action): Promise<{ xdr: string }> {
  if (!isAccount(source)) throw new TxError("That isn't a Stellar account address.");

  if (a.kind === "trust") {
    const acct = await horizon().loadAccount(source);
    const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK })
      .addOperation(Operation.changeTrust({ asset: USDC }))
      .setTimeout(300)
      .build();
    return { xdr: tx.toXDR() };
  }

  const c = await clientFor(source);
  const id = BigInt(a.id);
  let assembled: contract.AssembledTransaction<unknown>;
  try {
    switch (a.kind) {
      case "submit": {
        // A link to the work, or the work itself as text (how agents usually deliver).
        if (!a.link && !a.note) throw new TxError("Add a link to your work, or the work itself.");
        if (a.link) checkUrl(a.link);
        if ((a.note ?? "").length > 8000) throw new TxError("The text is too long (8,000 characters at most).");
        assembled = await c.submit({ id, submitter: source, hash: entryHash(a.link, a.note), agent: Boolean(a.agent) });
        break;
      }
      case "award":
        if (!a.winners.length || !a.winners.every(isAccount)) throw new TxError("Pick at least one winner.");
        assembled = await c.award({ id, winners: a.winners });
        break;
      case "reject":
        if (!isAccount(a.submitter)) throw new TxError("Unknown entry.");
        assembled = await c.reject({ id, submitter: a.submitter });
        break;
      case "settle":
        assembled = await c.settle({ id });
        break;
    }
  } catch (e) {
    throw new TxError(explain(e));
  }
  if (assembled.simulation && "error" in assembled.simulation) throw new TxError(explain(assembled.simulation.error));
  return { xdr: assembled.built!.toXDR() };
}

const ERRORS: Record<number, string> = {
  1: "That bounty doesn't exist.",
  2: "The prize split isn't valid.",
  3: "The deadline isn't valid.",
  4: "This bounty is closed to new entries.",
  5: "You've already entered this bounty.",
  6: "This bounty has reached its entry limit.",
  7: "This bounty isn't open to AI agents.",
  8: "Sponsors can't enter their own bounty.",
  9: "That address hasn't entered this bounty.",
  10: "Too early: the deadline or the judging window hasn't passed yet.",
  11: "Each winner must be a different, valid entry.",
  12: "This bounty has already paid out.",
};

/** Turn a simulation failure into a sentence. Contract errors arrive as `Error(Contract, #n)`. */
export function explain(e: unknown): string {
  if (e instanceof TxError) return e.message;
  const s = String(e instanceof Error ? e.message : e);
  const m = s.match(/Error\(Contract, #(\d+)\)/);
  if (m && ERRORS[Number(m[1])]) return ERRORS[Number(m[1])];
  if (/trustline|TrustLine/i.test(s)) return "Your account needs a USDC trustline first.";
  if (/balance|insufficient|underfunded/i.test(s)) return "Not enough USDC: entering posts a 1 USDC bond.";
  if (/Account not found|does not exist/i.test(s)) return "This account isn't on the network yet.";
  return "The network refused this transaction.";
}

export type Sent = { hash: string; method: string; args: unknown[] };

/** Check the signed transaction is one we pay for, fee-bump it and submit. */
export async function send(signedXdr: string): Promise<Sent> {
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK);
  if (tx instanceof FeeBumpTransaction) throw new TxError("Send the inner transaction, not a fee-bump.");
  const inner = tx as Transaction;
  if (inner.operations.length !== 1) throw new TxError("One operation per transaction.");
  const op = inner.operations[0];

  let method = "trust";
  let args: unknown[] = [];
  if (op.type === "changeTrust") {
    const line = (op as Operation.ChangeTrust).line;
    if (!("code" in line) || line.code !== USDC.code || line.issuer !== USDC.issuer) throw new TxError("Only the USDC trustline is sponsored.");
  } else if (op.type === "invokeHostFunction") {
    const fn = (op as Operation.InvokeHostFunction).func;
    if (fn.type !== "hostFunctionTypeInvokeContract") throw new TxError("Not a contract call.");
    const call = fn.invokeContract;
    if (Address.fromScAddress(call.contractAddress).toString() !== contractId()) throw new TxError("Only Lonca calls are sponsored.");
    method = call.functionName.toString();
    if (!METHODS.has(method)) throw new TxError("That call isn't sponsored.");
    args = call.args.map((v: xdr.ScVal) => scValToNative(v));
  } else {
    throw new TxError("That operation isn't sponsored.");
  }

  try {
    return { hash: await feeBumpAndSubmit(signedXdr), method, args };
  } catch (e) {
    throw new TxError(explain(e));
  }
}
