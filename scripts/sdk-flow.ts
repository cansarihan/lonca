/** The SDK end to end on testnet: a sponsor posts, a builder enters. Usage: npm run sdk-flow [-- http://localhost:3100] */
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca } from "../packages/lonca-sdk/src/index";

const lonca = new Lonca(process.argv[2] ?? "http://localhost:3100");
const sponsor = Lonca.keypairSigner(Keypair.random());
const builder = Lonca.keypairSigner(Keypair.random());
await lonca.ready(sponsor, 30);
const posted = await lonca.post(sponsor, {
  title: "SDK test: one sentence on why escrow matters", category: "content", prizes: [2], days: 3 / 1440, allowAgents: true, unlisted: true,
  brief: { sponsorName: "sdk-flow", description: "Posted by scripts/sdk-flow.ts through lonca-sdk.", requirements: ["One sentence"], skills: [] },
});
if (!("id" in posted)) throw new Error("unexpected approval");
console.log("posted", posted.id, (await lonca.bounty(posted.id)).prize_usdc, "USDC in", (await lonca.bounty(posted.id)).escrow.slice(0, 8));
await lonca.ready(builder);
console.log("entered", (await lonca.enter(builder, posted.id, { note: "Escrow turns a promise into a balance you can check." })).hash.slice(0, 10));
console.log("open bounties on the board:", (await lonca.bounties("open")).length);
