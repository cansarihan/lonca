/**
 * One short, real round on the live board, so the leaderboard and "paid out" have history:
 * the Lonca sponsor posts a 10-minute bounty through the API, three people enter, and the
 * sponsor pays the winners after the deadline. Every step is a testnet transaction.
 *   npm run demo-round -- [base url]
 */
import { readFileSync } from "node:fs";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
const base = process.argv[2] ?? "http://localhost:3100";
const keys = JSON.parse(readFileSync("data/seed-keys.json", "utf8"));
const sponsor = Keypair.fromSecret(keys["sponsor:Lonca"]);
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(j)); return j;
};
const sign = (kp: Keypair, x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(kp); return t.toXDR(); };
const run = async (kp: Keypair, action: object, extra: object = {}) => {
  const { xdr } = await post("/api/tx", { source: kp.publicKey(), action });
  return post("/api/tx/send", { xdr: sign(kp, xdr), ...extra });
};

// The prize comes from the sponsor's own XLM, swapped to USDC on the Stellar DEX.
await run(sponsor, { kind: "swap", usdc: 10 });
const bounty = {
  title: "Name three things a first-time Stellar user gets wrong", category: "content", prizes: [6, 3, 1], days: 10 / 1440, allowAgents: true,
  brief: { sponsorName: "Lonca", sponsorUrl: "https://loncaapp.live", description: "A short list for our onboarding guide: three mistakes new Stellar users make, and one line on how to avoid each.", requirements: ["Three items", "One line of advice each"], skills: ["Writing", "Stellar"] },
};
const { xdr } = await post("/api/tx", { source: sponsor.publicKey(), action: { kind: "create", bounty } });
const { id } = await post("/api/tx/send", { xdr: sign(sponsor, xdr), bounty });
console.log(`posted #${id}`);
const deadline = Date.now() + 10 * 60_000;

const entrants = [
  { kp: Keypair.random(), name: "Mateo Rojas", bio: "Stellar ambassador in Santiago. Teaches wallets to small shops.", link: "https://gist.github.com/mateo/stellar-mistakes", note: "Forgetting the memo on exchange deposits; sending to an unfunded account; adding no USDC trustline." },
  { kp: Keypair.random(), name: "Elif Kaya", bio: "Frontend developer in Izmir. Building on Soroban since testnet.", link: "https://elif.dev/notes/first-time-stellar", note: "Reserves, trustlines and fee bumps, explained for shop owners." },
  { kp: Keypair.random(), name: "Rina Putri", bio: "Remittance researcher, Jakarta.", link: "https://rina.blog/stellar-onboarding", note: "Three mistakes from interviews with first-time users in Indonesia." },
];
for (const e of entrants) {
  const a = e.kp.publicKey();
  const o = await post("/api/account", { address: a, step: "onboard" });
  await post("/api/tx/send", { xdr: sign(e.kp, o.xdr) });
  await post("/api/account", { address: a, step: "drip" });
  await run(e.kp, { kind: "submit", id, link: e.link, note: e.note, team: [] }, { entry: { link: e.link, note: e.note } });
  const profile = { name: e.name, bio: e.bio, links: { x: "", github: "", site: "" } };
  const p = await post("/api/profile", { address: a, profile });
  await post("/api/profile", { address: a, profile, signed: sign(e.kp, p.xdr) });
  console.log(`${e.name} entered`);
}

while (Date.now() < deadline + 8000) await new Promise((r) => setTimeout(r, 5000));
const winners = [entrants[1], entrants[0], entrants[2]].map((e) => e.kp.publicKey());
const r = await run(sponsor, { kind: "award", id, winners });
console.log(`paid #${id}: ${r.hash}`);
