/**
 * Passkey Kit, end to end against a local server: a software passkey (P-256, the same
 * curve as Face ID or Touch ID) creates a smart wallet, Lonca's relay deploys it, the
 * wallet gets test USDC, posts a bounty and enters another one. Every call is checked
 * by the browser's no-blind-signing check before the passkey signs it.
 * Needs `npm run dev` on :3100 (LONCA_NO_LIMITS=1).
 */
import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { p256 } from "@noble/curves/p256";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
process.env.NEXT_PUBLIC_LONCA_CONTRACT_ID ??= process.env.LONCA_CONTRACT_ID;
const { checkTx } = await import("../src/lib/txCheck");
const { signAuthEntries } = await import("../src/lib/smartWallet");
const { PasskeyKit } = await import("passkey-kit");
const { MemoryStorage } = await import("passkey-kit/storage");
// The kit's own SDK 16 copy, as the browser gets it through the next.config alias.
const sdk16 = await import(pathToFileURL(`${process.cwd()}/node_modules/passkey-kit/node_modules/@stellar/stellar-sdk/lib/esm/index.js`).href);

const base = process.env.LONCA_URL ?? "http://localhost:3100";
const ORIGIN = base, RP = "localhost";
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(j)); return j;
};
const get = async (path: string) => (await fetch(base + path)).json();

// ---- a software passkey -------------------------------------------------------------
const b64u = (b: Uint8Array | Buffer) => Buffer.from(b).toString("base64url");
const sha = (...parts: Uint8Array[]) => createHash("sha256").update(Buffer.concat(parts)).digest();
function cbor(v: unknown): Buffer {
  const head = (major: number, n: number) => n < 24 ? Buffer.from([major << 5 | n]) : n < 256 ? Buffer.from([major << 5 | 24, n]) : Buffer.from([major << 5 | 25, n >> 8, n & 255]);
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Uint8Array) return Buffer.concat([head(2, v.length), Buffer.from(v)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  throw new Error("cbor: unsupported");
}
const priv = p256.utils.randomPrivateKey();
const pub = p256.getPublicKey(priv, false); // 65 bytes, uncompressed
const credId = randomBytes(16);
const counter = Buffer.alloc(4);
const signWebAuthn = (authData: Buffer, clientData: Buffer) => Buffer.from(p256.sign(sha(authData, sha(clientData)), priv, { lowS: true }).toDERRawBytes());
const softWebAuthn = {
  async startRegistration({ optionsJSON }: { optionsJSON: { challenge: string } }) {
    const clientData = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge: optionsJSON.challenge, origin: ORIGIN }));
    const cose = cbor(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, pub.slice(1, 33)], [-3, pub.slice(33)]]));
    const authData = Buffer.concat([sha(Buffer.from(RP)), Buffer.from([0x45]), counter, Buffer.alloc(16), Buffer.from([0, credId.length]), credId, cose]);
    const att = cbor(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
    return {
      id: b64u(credId), rawId: b64u(credId), type: "public-key", clientExtensionResults: {}, authenticatorAttachment: "platform",
      response: { clientDataJSON: b64u(clientData), attestationObject: b64u(att), authenticatorData: b64u(authData), publicKey: b64u(pub), publicKeyAlgorithm: -7, transports: ["internal"] },
    } as never;
  },
  async startAuthentication({ optionsJSON }: { optionsJSON: { challenge: string } }) {
    const clientData = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: optionsJSON.challenge, origin: ORIGIN }));
    const authData = Buffer.concat([sha(Buffer.from(RP)), Buffer.from([0x05]), counter]);
    return {
      id: b64u(credId), rawId: b64u(credId), type: "public-key", clientExtensionResults: {},
      response: { clientDataJSON: b64u(clientData), authenticatorData: b64u(authData), signature: b64u(signWebAuthn(authData, clientData)), userHandle: b64u(Buffer.from("lonca")) },
    } as never;
  },
};

const kit = new PasskeyKit({
  rpcUrl: "https://soroban-testnet.stellar.org", networkPassphrase: Networks.TESTNET,
  walletWasmHash: "97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e",
  rpId: RP, allowedOrigins: [ORIGIN], WebAuthn: softWebAuthn, storage: new MemoryStorage(), timeoutInSeconds: 60,
});

// ---- the flow ---------------------------------------------------------------------
const created = await kit.createWallet("Lonca", "smart-flow");
const deployed = await post("/api/tx/send", { xdr: created.signedTx, smart: true });
await kit.confirmWalletCreation(created, deployed.hash);
const { contractId: wallet } = await kit.connectWallet({ keyId: created.keyIdBase64 });
console.log("wallet deployed by Lonca's relay", wallet, deployed.hash);
console.log("account", await get(`/api/account?address=${wallet}`));
console.log("test USDC", await post("/api/account", { address: wallet, step: "sponsor" }));

const signSmart = (xdr: string) => signAuthEntries(xdr, wallet!, async (entry) =>
  (await kit.signAuthEntry(sdk16.xdr.SorobanAuthorizationEntry.fromXDR(entry, "base64"))).toXDR("base64"));

const bounty0 = {
  title: "Smart wallet: a bounty posted with a passkey", category: "content", prizes: [4, 2], days: 10 / 1440, allowAgents: true, unlisted: true,
  brief: { sponsorName: "smart-flow", description: "Posted by a Passkey Kit smart wallet through Lonca's relay.", requirements: [], skills: [] },
};
// A classic account posts another; the wallet enters it with the 1 USDC bond.
const g = Keypair.random();
const signG = (x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(g); return t.toXDR(); };
const o = await post("/api/account", { address: g.publicKey(), step: "onboard" });
await post("/api/tx/send", { xdr: signG(o.xdr) });
await post("/api/account", { address: g.publicKey(), step: "sponsor" });
// Three minutes (judge-mode length), so the flow can wait for the deadline and pay the wallet.
const other = { ...bounty0, days: 3 / 1440, title: "Smart wallet: enter with a passkey", brief: { ...bounty0.brief, sponsorName: "smart-flow sponsor" } };
const c2 = await post("/api/tx", { source: g.publicKey(), action: { kind: "create", bounty: other } });
const made2 = await post("/api/tx/send", { xdr: signG(c2.xdr), bounty: other });
const entry = { link: "https://example.com/passkey-entry", note: "" };
const s = await post("/api/tx", { source: wallet, action: { kind: "submit", id: made2.id, ...entry } });
console.log("check:", await checkTx(s.xdr, { kind: "submit", source: wallet!, id: made2.id, ...entry }));
const signedS = await signSmart(s.xdr);
const entered = await post("/api/tx/send", { xdr: signedS, entry, smart: true });
console.log("entered bounty", made2.id, entered.hash);
// The wallet posts a bounty: create_bounty funds its Trustless Work escrow from the wallet.
const bounty = {
  title: "Smart wallet: a bounty posted with a passkey", category: "content", prizes: [4, 2], days: 10 / 1440, allowAgents: true, unlisted: true,
  brief: { sponsorName: "smart-flow", description: "Posted by a Passkey Kit smart wallet through Lonca's relay.", requirements: [], skills: [] },
};
const c = await post("/api/tx", { source: wallet, action: { kind: "create", bounty } });
console.log("check:", await checkTx(c.xdr, { kind: "create", source: wallet!, title: bounty.title, prizes: bounty.prizes, allowAgents: true }));
const signedC = await signSmart(c.xdr);
const made = await post("/api/tx/send", { xdr: signedC, bounty, smart: true });
console.log("posted bounty", made.id, made.hash);

const before = (await get(`/api/account?address=${wallet}`)).usdc;
console.log("wallet USDC after posting and entering", before);

// After the deadline the classic sponsor picks the wallet; Lonca's keeper pays it with claim.
const closes = Date.parse((await get(`/api/bounties/${made2.id}`)).entries_close);
console.log(`waiting ${Math.ceil((closes - Date.now()) / 1000) + 10}s for #${made2.id} to close…`);
await new Promise((r) => setTimeout(r, Math.max(0, closes - Date.now()) + 10_000));
const aw = await post("/api/tx", { source: g.publicKey(), action: { kind: "award", id: made2.id, winners: [wallet] } });
console.log("award", (await post("/api/tx/send", { xdr: signG(aw.xdr) })).hash);
const after = (await get(`/api/account?address=${wallet}`)).usdc;
console.log(`wallet USDC ${before} -> ${after} (1st place 4 USDC less Trustless Work's 0.3%, plus the 1 USDC bond back)`);
if (!(after > before + 4.9)) { console.log("FAIL: the wallet was not paid"); process.exit(1); }
console.log("smart wallet flow: deploy, drip, post, enter, win, paid");
process.exit(0);
