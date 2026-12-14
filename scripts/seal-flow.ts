/** A sealed bug report on testnet: the sponsor's wallet derives the key, a hunter seals a report, only the sponsor opens it. Needs `npm run dev` on :3100. */
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { sealKeyTx, sealKeyFrom, seal, unseal } from "../src/lib/seal";
const base = "http://localhost:3100";
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(j)); return j;
};
const signer = (kp: Keypair) => (x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(kp); return t.toXDR(); };
const onboard = async (kp: Keypair) => { const o = await post("/api/account", { address: kp.publicKey(), step: "onboard" }); if (o.xdr) await post("/api/tx/send", { xdr: signer(kp)(o.xdr) }); };
const sponsor = Keypair.random(), hunter = Keypair.random();
await onboard(sponsor); await post("/api/account", { address: sponsor.publicKey(), step: "sponsor" });
const key = await sealKeyFrom(signer(sponsor)(sealKeyTx(sponsor.publicKey())));
const bounty = { title: "Seal test: find a bug in the demo", category: "bug", prizes: [2], days: 3 / 1440, allowAgents: true, unlisted: true,
  brief: { sponsorName: "seal-test", description: "Testing sealed reports end to end on testnet.", requirements: [], skills: [], sealKey: key.publicKey } };
const { xdr } = await post("/api/tx", { source: sponsor.publicKey(), action: { kind: "create", bounty } });
const { id } = await post("/api/tx/send", { xdr: signer(sponsor)(xdr), bounty });
const pub = await (await fetch(`${base}/api/bounties/${id}`)).json();
console.log(`posted bug bounty #${id}; sealing key published with the brief:`, pub.seal_key === key.publicKey);
await onboard(hunter); await post("/api/account", { address: hunter.publicKey(), step: "drip" });
const entry = { note: await seal(JSON.stringify({ report: "settle() can be called twice if ...", link: "https://example.com/poc" }), pub.seal_key) };
const s = await post("/api/tx", { source: hunter.publicKey(), action: { kind: "submit", id, ...entry } });
await post("/api/tx/send", { xdr: signer(hunter)(s.xdr), entry });
const { reports } = await (await fetch(`${base}/api/bounties/${id}/reports`)).json();
console.log("reports stored:", reports.length, "| plaintext on the server:", JSON.stringify(reports).includes("settle()"));
const again = await sealKeyFrom(signer(sponsor)(sealKeyTx(sponsor.publicKey())));
console.log("sponsor opens:", await unseal(reports[0].sealed, again.secret));
