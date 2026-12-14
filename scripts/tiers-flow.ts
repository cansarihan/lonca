/**
 * Contract v4 on testnet: a bug bounty pays by severity and skips the levels nobody found;
 * Lonca's keeper pays each winner after the award; a builders-only bounty refuses an
 * account without a verified GitHub.
 * Usage: npm run tiers-flow [-- http://localhost:3100]
 */
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca } from "../packages/lonca-sdk/src/index";

const base = process.argv[2] ?? "http://localhost:3100";
const lonca = new Lonca(base);
const usdc = async (a: string) => (await (await fetch(`${base}/api/account?address=${a}`)).json()).usdc as number;
const sleep = (s: number) => new Promise((ok) => setTimeout(ok, s * 1000));

const sponsor = Lonca.keypairSigner(Keypair.random());
const [high, medium] = [Lonca.keypairSigner(Keypair.random()), Lonca.keypairSigner(Keypair.random())];
await lonca.ready(sponsor, 30);

const gated = await lonca.post(sponsor, {
  title: "tiers test: builders only", category: "content", prizes: [1], days: 3, allowAgents: false, unlisted: true,
  brief: { sponsorName: "tiers-flow", description: "Posted by scripts/tiers-flow.ts.", requirements: ["One line"], skills: [], buildersOnly: true },
});
if (!("id" in gated)) throw new Error("unexpected approval");
await lonca.ready(high);
try { await lonca.enter(high, gated.id, { note: "No GitHub proof here." }); throw new Error("builders-only entry should be refused"); }
catch (e) { console.log("refused (no verified GitHub):", (e as Error).message); }

const posted = await lonca.post(sponsor, {
  title: "tiers test: severity prizes", category: "bug", prizes: [3, 2, 1], days: 3 / 1440, allowAgents: false, unlisted: true,
  brief: { sponsorName: "tiers-flow", description: "Posted by scripts/tiers-flow.ts.", requirements: ["A report"], skills: [] },
});
if (!("id" in posted)) throw new Error("unexpected approval");
const id = posted.id;
await lonca.ready(medium);
await lonca.enter(high, id, { note: "High: a missing auth check." });
await lonca.enter(medium, id, { note: "Medium: an unchecked bound." });
const close = new Date((await lonca.bounty(id)).entries_close).getTime();
console.log(`#${id}: two reports in, waiting for the deadline`);
await sleep(Math.max(0, (close - Date.now()) / 1000) + 8);

const before = [await usdc(sponsor.address), await usdc(high.address), await usdc(medium.address)];
try { await lonca.award(sponsor, id, [high.address, medium.address], [1, 1]); throw new Error("same tier twice should be refused"); }
catch (e) { console.log("refused (same tier twice):", (e as Error).message); }
await lonca.award(sponsor, id, [high.address, medium.address], [1, 2]);
const after = [await usdc(sponsor.address), await usdc(high.address), await usdc(medium.address)];
const d = (i: number) => (after[i] - before[i]).toFixed(3);
console.log(`paid: high +${d(1)} (2 USDC tier + bond), medium +${d(2)} (1 USDC tier + bond), sponsor +${d(0)} (unfound critical tier back)`);
if (!(after[1] - before[1] > 2.9 && after[2] - before[2] > 1.9 && after[0] - before[0] > 2.9)) throw new Error("payouts don't match the tiers");
console.log(`✓ ${base}/b/${id}`);
