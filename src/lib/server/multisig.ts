/**
 * Shared control of a sponsor account with Stellar's own multisig. Co-signers are
 * added as account signers and the medium threshold is raised, so the network itself
 * refuses an award, a spam mark or a withdrawal until enough of them have signed.
 * Lonca only collects signatures on one transaction and submits it once it's enough.
 */
import { randomBytes } from "node:crypto";
import { Keypair, Networks, Operation, StrKey, Transaction, TransactionBuilder, BASE_FEE } from "@stellar/stellar-sdk";
import { horizon } from "./testnet";
import { platform, submitAndWait } from "./platform";
import { store } from "./store";

export type Control = { threshold: number; signers: { key: string; weight: number }[] };

export class MultisigError extends Error {}

/** Signers and the medium threshold (what payments and contract calls need). */
export async function controlOf(address: string): Promise<Control | null> {
  const acct = await horizon().loadAccount(address).catch(() => null);
  if (!acct) return null;
  return {
    threshold: Math.max(1, acct.thresholds.med_threshold),
    signers: acct.signers.filter((s) => s.type === "ed25519_public_key" && s.weight > 0).map((s) => ({ key: s.key, weight: s.weight })),
  };
}

export const isShared = (c: Control | null) => Boolean(c && c.threshold > 1);

/**
 * The checks that need no network: one to four distinct co-signers other than the account,
 * and a threshold the signers can actually reach (2 up to co-signers + 1, counting the owner).
 * Returns the cleaned list.
 */
export function checkSetup(address: string, cosigners: unknown, threshold: unknown): string[] {
  if (!Array.isArray(cosigners)) throw new MultisigError("Add between one and four co-signers.");
  const list = [...new Set(cosigners.map((c) => String(c ?? "").trim()).filter(Boolean))];
  if (list.length < 1 || list.length > 4) throw new MultisigError("Add between one and four co-signers.");
  if (!list.every((c) => StrKey.isValidEd25519PublicKey(c)) || list.includes(address)) throw new MultisigError("Each co-signer is another Stellar address (G…).");
  const max = list.length + 1;
  if (typeof threshold !== "number" || !Number.isInteger(threshold) || threshold < 2 || threshold > max) {
    throw new MultisigError(max === 2
      ? "With one co-signer, signatures needed must be 2: you and the co-signer."
      : `Signatures needed must be a whole number from 2 to ${max}: you and ${list.length} co-signers can give at most ${max}.`);
  }
  return list;
}

/**
 * One transaction that adds the co-signers and sets the thresholds. Lonca sponsors
 * the signers' reserves (CAP-33), so the account still needs no XLM. High threshold
 * equals medium: changing signers later needs the same approvals.
 */
export async function setupTx(address: string, cosigners: string[], threshold: number): Promise<string> {
  const list = checkSetup(address, cosigners, threshold);
  const now = await controlOf(address);
  if (!now) throw new MultisigError("Open the account first.");
  if (isShared(now)) throw new MultisigError("This account already has co-signers.");
  const kp = platform();
  const tx = new TransactionBuilder(await horizon().loadAccount(kp.publicKey()), { fee: String(Number(BASE_FEE) * 10), networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: address }));
  for (const key of list) tx.addOperation(Operation.setOptions({ source: address, signer: { ed25519PublicKey: key, weight: 1 } }));
  tx.addOperation(Operation.setOptions({ source: address, masterWeight: 1, lowThreshold: 1, medThreshold: threshold, highThreshold: threshold }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: address }));
  const built = tx.setTimeout(300).build();
  built.sign(kp);
  return built.toXDR();
}

/** True when `tx` is exactly a setup transaction Lonca built. */
export function isSetup(tx: Transaction): boolean {
  const me = platform().publicKey();
  const ops = tx.operations;
  if (tx.source !== me || ops.length < 4 || ops.length > 7) return false;
  const begin = ops[0], end = ops[ops.length - 1], last = ops[ops.length - 2];
  if (begin.type !== "beginSponsoringFutureReserves" || (begin.source && begin.source !== me)) return false;
  const who = begin.sponsoredId;
  const adds = ops.slice(1, -2);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clean = (o: any) => [o.inflationDest, o.clearFlags, o.setFlags, o.homeDomain].every((v) => v === undefined);
  if (!adds.every((o) => o.type === "setOptions" && o.source === who && clean(o) && o.signer && "ed25519PublicKey" in o.signer && o.signer.weight === 1
    && o.masterWeight === undefined && o.medThreshold === undefined)) return false;
  if (last.type !== "setOptions" || last.source !== who || !clean(last) || last.signer || last.masterWeight !== 1) return false;
  if (last.medThreshold !== last.highThreshold || (last.medThreshold ?? 0) < 2) return false;
  return end.type === "endSponsoringFutureReserves" && end.source === who;
}

export const submitSetup = (tx: Transaction) => submitAndWait(tx);

/** Signers whose signature on `tx` verifies, and their total weight. */
export function signedBy(tx: Transaction, control: Control): { keys: string[]; weight: number } {
  const hash = tx.hash();
  const keys = control.signers.filter((s) => {
    const kp = Keypair.fromPublicKey(s.key);
    return tx.signatures.some((sig) => {
      const raw = Buffer.from(sig.toXDR());
      return raw.subarray(0, 4).equals(kp.signatureHint()) && kp.verify(hash, raw.subarray(8, 8 + raw.readUInt32BE(4)));
    });
  }).map((s) => s.key);
  return { keys, weight: control.signers.filter((s) => keys.includes(s.key)).reduce((a, s) => a + s.weight, 0) };
}

/** Add the verified signatures in `incoming` to `base` (same transaction). */
export function mergeSignatures(base: Transaction, incoming: Transaction, control: Control): Transaction {
  if (!Buffer.from(base.hash()).equals(Buffer.from(incoming.hash()))) throw new MultisigError("That's a different transaction.");
  const have = new Set(base.signatures.map((s) => Buffer.from(s.toXDR()).toString("base64")));
  for (const s of incoming.signatures) {
    const key = Buffer.from(s.toXDR()).toString("base64");
    if (have.has(key)) continue;
    const probe = TransactionBuilder.fromXDR(base.toXDR(), Networks.TESTNET) as Transaction;
    probe.signatures.length = 0;
    probe.signatures.push(s);
    if (signedBy(probe, control).keys.length === 0) continue; // not from a co-signer
    base.signatures.push(s);
    have.add(key);
  }
  return base;
}

export type Pending = {
  id: string; account: string; xdr: string; summary: string; created: string;
  /** What /api/tx/send was given with the transaction, replayed when it's submitted. */
  extra?: Record<string, unknown>;
  hash?: string; error?: string;
};

export async function propose(account: string, xdr: string, summary: string, extra?: Record<string, unknown>): Promise<Pending> {
  const p: Pending = { id: randomBytes(9).toString("base64url"), account, xdr, summary, created: new Date().toISOString(), extra };
  await store.setPending(p);
  return p;
}
