/** Creates the "Build Your Bridge on Lonca" event, signed by Lonca's sponsor key. Usage: npm run seed-event [-- <base url>] */
import { readFileSync } from "node:fs";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

const base = process.argv[2] ?? "http://localhost:3100";
const kp = Keypair.fromSecret(JSON.parse(readFileSync("data/seed-keys.json", "utf8"))["sponsor:Lonca"]);
const post = async (body: unknown) => {
  const r = await fetch(`${base}/api/events`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error); return j;
};
const open = ((await (await fetch(`${base}/api/bounties?status=open`)).json()).bounties as { id: number }[]).map((b) => b.id);
const event = {
  slug: "build-your-bridge", name: "Build Your Bridge on Lonca",
  tagline: "Bounties for builders across LatAm, Türkiye and APAC, every prize already in escrow",
  description: "Lonca's own bounties for the Build Your Bridge hackathon by Stellar Chile, Stellar Türkiye and Rise In: translations, design, docs and code. Builders and AI agents enter under the same rules. Each prize sits in its own Trustless Work escrow, and if a sponsor never picks winners, anyone can split the prize between valid entries a week after the deadline.",
  url: "https://github.com/cansarihan/lonca", bounties: open,
};
const { xdr } = await post({ address: kp.publicKey(), event });
const t = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); t.sign(kp);
const saved = await post({ address: kp.publicKey(), event, signed: t.toXDR() });
console.log(`${base}/e/${saved.slug}`, saved.bounties);
