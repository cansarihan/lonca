/**
 * A Stellar key from a passkey. WebAuthn's PRF extension returns the same 32 bytes
 * every time the same passkey signs the same salt, and that becomes the account's
 * ed25519 seed. Nothing is stored: the passkey (synced by iCloud Keychain, Google
 * Password Manager or Windows Hello) is the only thing that can produce the key.
 */
import { Keypair } from "@stellar/stellar-sdk";

const SALT = new TextEncoder().encode("lonca:stellar-key:v1");
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b))));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

export const passkeySupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window;

const NO_PRF = "This passkey can't derive a key here (no WebAuthn PRF). Try Chrome or Safari 18+ with iCloud Keychain or Google Password Manager, or sign in with email or Google.";

function prfSeed(cred: PublicKeyCredential): Uint8Array | null {
  const out = cred.getClientExtensionResults() as { prf?: { results?: { first?: ArrayBuffer } } };
  const first = out.prf?.results?.first;
  return first ? new Uint8Array(first).slice(0, 32) : null;
}

/** Unlock with an existing passkey: one biometric prompt, returns the key and the credential id. */
export async function unlockPasskey(credentialId?: string): Promise<{ kp: Keypair; id: string }> {
  const cred = (await navigator.credentials.get({
    publicKey: {
      challenge: random(32),
      rpId: location.hostname,
      userVerification: "required",
      allowCredentials: credentialId ? [{ type: "public-key", id: unb64(credentialId) }] : [],
      extensions: { prf: { eval: { first: SALT } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("The passkey prompt was closed.");
  const seed = prfSeed(cred);
  if (!seed) throw new Error(NO_PRF);
  return { kp: Keypair.fromRawEd25519Seed(Buffer.from(seed)), id: b64(cred.rawId) };
}

/** Make a new passkey for Lonca, then derive its key (some browsers need a second prompt for that). */
export async function createPasskey(): Promise<{ kp: Keypair; id: string }> {
  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge: random(32),
      rp: { name: "Lonca", id: location.hostname },
      user: { id: random(16), name: `lonca-${new Date().toISOString().slice(0, 10)}`, displayName: "Lonca account" },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      extensions: { prf: { eval: { first: SALT } } } as AuthenticationExtensionsClientInputs,
    },
  })) as PublicKeyCredential | null;
  if (!cred) throw new Error("The passkey prompt was closed.");
  const ext = cred.getClientExtensionResults() as { prf?: { enabled?: boolean } };
  if (ext.prf && ext.prf.enabled === false) throw new Error(NO_PRF);
  const id = b64(cred.rawId);
  const seed = prfSeed(cred);
  if (seed) return { kp: Keypair.fromRawEd25519Seed(Buffer.from(seed)), id };
  return unlockPasskey(id);
}
