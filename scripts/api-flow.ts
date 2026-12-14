/** Walks the wallet API the way a browser does: new account, trustline, test USDC, an entry, then two calls the contract must refuse. Needs `npm run dev` on :3100. */
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
const base = "http://localhost:3100";
const kp = Keypair.random();
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(j)); return j;
};
const sign = (x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(kp); return t.toXDR(); };
(async () => {
  const a = kp.publicKey();
  console.log("create", await post("/api/account", { address: a, step: "create" }));
  const t = await post("/api/tx", { source: a, action: { kind: "trust" } });
  console.log("trust", (await post("/api/tx/send", { xdr: sign(t.xdr) })).hash);
  console.log("drip", await post("/api/account", { address: a, step: "drip" }));
  const entry = { link: "https://example.com/walkthrough.mp4", note: "flow test" };
  const s = await post("/api/tx", { source: a, action: { kind: "submit", id: 6, ...entry } });
  console.log("submit", (await post("/api/tx/send", { xdr: sign(s.xdr), entry })).hash);
  try { await post("/api/tx", { source: a, action: { kind: "submit", id: 6, ...entry } }); } catch (e) { console.log("again ->", String(e).slice(0, 120)); }
  try { await post("/api/tx", { source: a, action: { kind: "settle", id: 6 } }); } catch (e) { console.log("settle early ->", String(e).slice(0, 140)); }
  console.log("sponsor drip", await post("/api/account", { address: a, step: "sponsor" }));
  const bounty = {
    title: "Test: explain fee bumps to a new Stellar developer", category: "content", prizes: [4, 2], days: 10 / 1440, allowAgents: true,
    brief: { sponsorName: "api-flow", description: "One page on CAP-15 fee bumps: who pays, who signs, and when to use them.", requirements: ["Under 600 words"], skills: ["Writing"] },
  };
  const c = await post("/api/tx", { source: a, action: { kind: "create", bounty } });
  const made = await post("/api/tx/send", { xdr: sign(c.xdr), bounty });
  console.log("created bounty", made.id, made.hash);
  const page = await fetch(`${base}/b/${made.id}`);
  console.log("bounty page", page.status, (await page.text()).includes("CAP-15") ? "shows the brief" : "MISSING brief");
  console.log("addr", a);
})().catch((e) => { console.error(e); process.exit(1); });
