/**
 * Signed writes without sessions. The client posts a change; the server answers with a
 * never-submitted transaction whose manageData op carries the change's hash under a
 * purpose key; the wallet signs it; the server checks the signature and saves.
 * Used by profiles, events, questions, votes and agent cards.
 */
import { createHash } from "node:crypto";
import { proofTx, verifyProof, ProfileError } from "./profile";

export const SignedError = ProfileError;

export const digestOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest();

/** Step one: the proof to sign for this exact value. */
export function proofFor(address: string, purpose: string, value: unknown) {
  return proofTx(address, digestOf(value), purpose).toXDR();
}

/** Step two: throws unless `signed` is `address`'s signature over this exact value. */
export function checkSigned(signed: string, address: string, purpose: string, value: unknown) {
  verifyProof(signed, address, digestOf(value), purpose);
}
