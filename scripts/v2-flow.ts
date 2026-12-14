/**
 * The v2 rules on testnet, every step a real transaction:
 * a prize set in BRL and locked at Reflector's on-chain price, a team entry,
 * a spam mark that is appealed, an award the contract refuses while the appeal is open,
 * the arbiter overturning it, and the payout split by the team's shares.
 *   npm run v2-flow
 */
import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
process.loadEnvFile(".env.local");
const { friendbot, trustAndBuyUsdc, usdcBalance } = await import("../src/lib/server/testnet");
const { call, read, fromUnits, usdc, Kind, contractId, claimEntries } = await import("../src/lib/server/lonca");
const { platform } = await import("../src/lib/server/platform");
const { escrowBalance } = await import("../src/lib/server/board");

const step = (s: string) => console.log(`\n▸ ${s}`);
const sha = (s: string) => createHash("sha256").update(s).digest();
const sleepUntil = async (unix: number) => { while (Date.now() / 1000 < unix) await new Promise((r) => setTimeout(r, 2000)); };

const sponsor = Keypair.random(), lead = Keypair.random(), mate = Keypair.random(), lucia = Keypair.random();
step(`Contract ${contractId()}`);
await Promise.all([sponsor, lead, mate, lucia].map((k) => friendbot(k.publicKey())));
await trustAndBuyUsdc(sponsor, "20");
await Promise.all([lead, mate, lucia].map((k) => trustAndBuyUsdc(k, "1")));

step("Sponsor sets the prize in Brazilian reais: 50 BRL and 20 BRL");
const deadline = Math.floor(Date.now() / 1000) + 45;
const { result: id } = await call<bigint>(sponsor, "create_bounty", {
  sponsor: sponsor.publicKey(), kind: Kind.Design, title: "Poster for a Sao Paulo meetup",
  brief: sha("poster"), prizes: [usdc(50), usdc(20)], deadline: BigInt(deadline), allow_agents: true, currency: "BRL",
});
const b = await read<{ prizes: bigint[]; escrow: string }>("bounty", { id });
const q = await read<{ price: bigint; decimals: number; at: bigint }>("quote", { id });
console.log(`  #${id}: Reflector said 1 BRL = ${(Number(q.price) / 10 ** q.decimals).toFixed(4)} USD; locked ${b.prizes.map((p) => fromUnits(p).toFixed(2)).join(" + ")} USDC`);
console.log(`  escrow holds ${await escrowBalance(b.escrow)} USDC`);

step("A team of two enters (70/30), and Lucia enters alone");
await call(lead, "submit", { id, submitter: lead.publicKey(), hash: sha("team"), agent: false,
  team: [{ to: lead.publicKey(), bps: 7000 }, { to: mate.publicKey(), bps: 3000 }] });
await call(lucia, "submit", { id, submitter: lucia.publicKey(), hash: sha("lucia"), agent: false, team: [] });

step("Sponsor marks Lucia's entry as spam; she appeals");
await call(sponsor, "reject", { id, submitter: lucia.publicKey() });
await call(lucia, "dispute", { id, submitter: lucia.publicKey() });
console.log(`  open appeals: ${(await read<{ disputes: number }>("bounty", { id })).disputes}`);

await sleepUntil(deadline + 6);
step("After the deadline the sponsor tries to award while the appeal is open");
try { await call(sponsor, "award", { id, winners: [lead.publicKey()] }); console.log("  !! accepted"); process.exit(1); }
catch (e) { console.log(`  refused: ${/#17|DisputeOpen/.test(String(e)) ? "DisputeOpen" : String(e).slice(0, 120)}`); }

step("The arbiter overturns the spam mark");
await call(platform(), "resolve", { id, submitter: lucia.publicKey(), overturn: true });

step("Sponsor awards: Lucia 1st, the team 2nd");
const before = await Promise.all([lead, mate, lucia].map((k) => usdcBalance(k.publicKey())));
await call(sponsor, "award", { id, winners: [lucia.publicKey(), lead.publicKey()] });
await claimEntries(sponsor, id);
const after = await Promise.all([lead, mate, lucia].map((k) => usdcBalance(k.publicKey())));
["team lead (70%)", "teammate (30%)", "Lucia"].forEach((n, i) => console.log(`  ${n}: +${(after[i] - before[i]).toFixed(4)} USDC`));
const badge = await read<bigint>("balance", { id: mate.publicKey() });
console.log(`  teammate's LWIN badge balance: ${badge}`);
console.log(`  escrow left: ${await escrowBalance(b.escrow)} USDC ${(await escrowBalance(b.escrow)) === 0 ? "✓" : "✗"}`);
