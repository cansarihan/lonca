/**
 * Contract v3 on testnet: an entrant withdraws before the deadline and gets the bond back;
 * a sponsor extends a bounty nobody has entered, and can't once someone has.
 * Usage: npm run v3-flow [-- http://localhost:3100]
 */
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca } from "../packages/lonca-sdk/src/index";

const lonca = new Lonca(process.argv[2] ?? "http://localhost:3100");
const sponsor = Lonca.keypairSigner(Keypair.random());
const builder = Lonca.keypairSigner(Keypair.random());
const usdc = async (a: string) => (await (await fetch(`${process.argv[2] ?? "http://localhost:3100"}/api/account?address=${a}`)).json()).usdc as number;

await lonca.ready(sponsor, 30);
const posted = await lonca.post(sponsor, {
  title: "v3 test: one line on why deadlines matter", category: "content", prizes: [2], days: 3, allowAgents: false, unlisted: true,
  brief: { sponsorName: "v3-flow", description: "Posted by scripts/v3-flow.ts.", requirements: ["One line"], skills: [] },
});
if (!("id" in posted)) throw new Error("unexpected approval");
const id = posted.id;
const before = (await lonca.bounty(id)).entries_close;
await lonca.extend(sponsor, id, 7);
const after = (await lonca.bounty(id)).entries_close;
console.log(`extended #${id}: ${before} -> ${after}`);

await lonca.ready(builder);
const start = await usdc(builder.address);
await lonca.enter(builder, id, { note: "A deadline is a promise with a date." });
console.log("entered; balance", start, "->", await usdc(builder.address));
try { await lonca.extend(sponsor, id, 3); throw new Error("extend should be refused"); }
catch (e) { console.log("refused extend with an entry in:", (e as Error).message); }
await lonca.withdrawEntry(builder, id);
console.log("withdrew; balance back to", await usdc(builder.address), "entries now", (await lonca.bounty(id)).entries);
await lonca.enter(builder, id, { note: "Entered again after withdrawing." });
console.log("re-entered; entries", (await lonca.bounty(id)).entries);
