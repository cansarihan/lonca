/**
 * Sealed bug reports. A sponsor's sealing key comes from their wallet: it signs one
 * fixed transaction that is never submitted, and ed25519 signatures are deterministic,
 * so the same wallet always gets the same X25519 key. Reports are encrypted in the
 * reporter's browser (X25519 + XChaCha20-Poly1305); Lonca stores only ciphertext.
 */
import { x25519 } from "@noble/curves/ed25519";
import { xchacha20poly1305 } from "@noble/ciphers/chacha";
import { Account, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

const PREFIX = "sealed:v1:";
const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function sha256(...parts: Uint8Array[]): Promise<Uint8Array> {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return new Uint8Array(await crypto.subtle.digest("SHA-256", all));
}

/** The transaction a wallet signs to derive its sealing key. Sequence 0 and a data entry: it can never be submitted usefully. */
export function sealKeyTx(address: string): string {
  return new TransactionBuilder(new Account(address, "-1"), { fee: "100", networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 1 } })
    .addOperation(Operation.manageData({ name: "lonca:seal-key", value: "v1" }))
    .build()
    .toXDR();
}

/** The sealing key pair from the wallet's signature over `sealKeyTx`. */
export async function sealKeyFrom(signedXdr: string): Promise<{ secret: Uint8Array; publicKey: string }> {
  const tx = TransactionBuilder.fromXDR(signedXdr, Networks.TESTNET);
  // DecoratedSignature XDR: 4-byte hint, 4-byte length, then the signature.
  const first = tx.signatures[0];
  if (!first) throw new Error("The wallet didn't sign.");
  const raw = new Uint8Array(first.toXDR());
  const len = new DataView(raw.buffer, raw.byteOffset).getUint32(4);
  const sig = raw.slice(8, 8 + len);
  const secret = await sha256(enc.encode("lonca:seal:v1"), new Uint8Array(sig));
  return { secret, publicKey: b64(x25519.getPublicKey(secret)) };
}

export const isSealed = (s?: string) => Boolean(s?.startsWith(PREFIX));

/** Encrypt `text` so only the holder of `recipient`'s secret can read it. */
export async function seal(text: string, recipient: string): Promise<string> {
  const to = unb64(recipient);
  const eph = x25519.utils.randomPrivateKey();
  const ephPub = x25519.getPublicKey(eph);
  const key = await sha256(x25519.getSharedSecret(eph, to), ephPub, to);
  const nonce = crypto.getRandomValues(new Uint8Array(24));
  const ct = xchacha20poly1305(key, nonce).encrypt(enc.encode(text));
  const out = new Uint8Array(32 + 24 + ct.length);
  out.set(ephPub, 0); out.set(nonce, 32); out.set(ct, 56);
  return PREFIX + b64(out);
}

/** Decrypt a sealed report; throws if it wasn't sealed to this key or was changed. */
export async function unseal(sealed: string, secret: Uint8Array): Promise<string> {
  if (!isSealed(sealed)) throw new Error("Not a sealed report.");
  const raw = unb64(sealed.slice(PREFIX.length));
  const ephPub = raw.slice(0, 32), nonce = raw.slice(32, 56), ct = raw.slice(56);
  const key = await sha256(x25519.getSharedSecret(secret, ephPub), ephPub, x25519.getPublicKey(secret));
  return new TextDecoder().decode(xchacha20poly1305(key, nonce).decrypt(ct));
}
