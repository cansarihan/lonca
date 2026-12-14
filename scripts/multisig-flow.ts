/** A 2-of-3 sponsor account on testnet: one signature holds the award, a stranger is refused, a co-signer sends it. Needs `npm run dev` on :3100. */
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
const base = "http://localhost:3100";
const call = async (path: string, body?: unknown) => {
  const r = await fetch(base + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined);
  const j = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(j)); return j;
};
const sig = (kp: Keypair) => (x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(kp); return t.toXDR(); };
const onboard = async (kp: Keypair) => { const o = await call("/api/account", { address: kp.publicKey(), step: "onboard" }); if (o.xdr) await call("/api/tx/send", { xdr: sig(kp)(o.xdr) }); };
const A = Keypair.random(), B = Keypair.random(), C = Keypair.random(), H = Keypair.random();
await onboard(A); await call("/api/account", { address: A.publicKey(), step: "sponsor" });
const bounty = { title: "Multisig test: shared sponsor account", category: "content", prizes: [3], days: 3 / 1440, allowAgents: true, unlisted: true,
  brief: { sponsorName: "multisig-test", description: "Testing a 2-of-3 sponsor account on testnet.", requirements: [], skills: [] } };
let r = await call("/api/tx", { source: A.publicKey(), action: { kind: "create", bounty } });
const { id } = await call("/api/tx/send", { xdr: sig(A)(r.xdr), bounty });
const deadline = Date.now() + 180_000;
console.log("posted", id);
r = await call("/api/tx", { source: A.publicKey(), action: { kind: "cosigners", cosigners: [B.publicKey(), C.publicKey()], threshold: 2 } });
console.log("setup", (await call("/api/tx/send", { xdr: sig(A)(r.xdr) })).hash?.slice(0, 8));
const acct = await (await fetch(`https://horizon-testnet.stellar.org/accounts/${A.publicKey()}`)).json();
console.log("thresholds", acct.thresholds, "signers", acct.signers.length, "xlm", acct.balances.find((b: { asset_type: string }) => b.asset_type === "native")?.balance);
await onboard(H); await call("/api/account", { address: H.publicKey(), step: "drip" });
const entry = { link: "https://example.com/entry" };
r = await call("/api/tx", { source: H.publicKey(), action: { kind: "submit", id, ...entry } });
await call("/api/tx/send", { xdr: sig(H)(r.xdr), entry });
console.log("entered; waiting for the deadline");
while (Date.now() < deadline + 8000) await new Promise((x) => setTimeout(x, 5000));
r = await call("/api/tx", { source: A.publicKey(), action: { kind: "award", id, winners: [H.publicKey()] } });
const held = await call("/api/tx/send", { xdr: sig(A)(r.xdr) });
console.log("award by one signer:", JSON.stringify(held));
const st = await call(`/api/cosign/${held.pending}`);
console.log("summary:", st.summary, "have", st.have, "need", st.need);
try { await call(`/api/cosign/${held.pending}`, { xdr: sig(Keypair.random())(st.xdr) }); } catch (e) { console.log("stranger refused:", String(e).slice(0, 120)); }
const done = await call(`/api/cosign/${held.pending}`, { xdr: sig(B)(st.xdr) });
console.log("after B:", done.have, "/", done.need, "hash", done.hash, "error", done.error);
console.log("bounty status:", (await call(`/api/bounties/${id}`)).status);
