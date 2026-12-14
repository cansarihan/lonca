/**
 * The whole bounty lifecycle on testnet, every step a real transaction:
 * a sponsor opens a 3-prize bounty (escrow deployed and funded in one call),
 * two people and one AI agent submit, the sponsor awards after the deadline,
 * and the prizes land in the winners' accounts, less Trustless Work's 0.3%.
 *
 *   npm run e2e            award path
 *   npm run e2e -- --ghost sponsor never awards; anyone settles (uses the demo instance)
 */
import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
process.loadEnvFile(".env.local");
const ghost = process.argv.includes("--ghost");
if (ghost) process.env.LONCA_CONTRACT_ID = process.env.LONCA_DEMO_CONTRACT_ID;
const { friendbot, trustAndBuyUsdc, usdcBalance } = await import("../src/lib/server/testnet");
const { call, read, usdc, fromUnits, Kind, contractId, claimEntries } = await import("../src/lib/server/lonca");

const step = (s: string) => console.log(`\n▸ ${s}`);
const sha = (s: string) => createHash("sha256").update(s).digest();
const sleepUntil = async (unix: number) => { while (Date.now() / 1000 < unix) await new Promise((r) => setTimeout(r, 2000)); };
const short = (k: Keypair) => k.publicKey().slice(0, 6);

const sponsor = Keypair.random();
const ayse = Keypair.random(), mateo = Keypair.random(), agent = Keypair.random();
const hunters = [ayse, mateo, agent];

step(`Contract ${contractId()}`);
step("Fund five testnet accounts and buy test USDC on the DEX");
await Promise.all([sponsor, ...hunters].map((k) => friendbot(k.publicKey())));
await trustAndBuyUsdc(sponsor, "7");
await Promise.all(hunters.map((k) => trustAndBuyUsdc(k, "1")));

step("Sponsor opens a bounty: 3 / 2 / 1 USDC. The escrow is deployed and funded in the same transaction");
const deadline = Math.floor(Date.now() / 1000) + 50;
const { result: id, hash } = await call<bigint>(sponsor, "create_bounty", {
  sponsor: sponsor.publicKey(),
  kind: Kind.Content,
  title: "Explain Soroban storage TTL in one thread",
  brief: sha("Write an X thread that explains persistent vs temporary storage and TTL extension."),
  prizes: [usdc(3), usdc(2), usdc(1)],
  deadline: BigInt(deadline),
  allow_agents: true,
  currency: undefined,
});
const b = await read<{ escrow: string }>("bounty", { id });
console.log(`  bounty #${id}  escrow ${b.escrow}  tx ${hash.slice(0, 10)}…`);
console.log(`  escrow holds ${await escrowBalance(b.escrow)} USDC, sponsor has ${await usdcBalance(sponsor.publicKey())}`);

step("Two people and one AI agent submit. Each posts a 1 USDC bond");
for (const [k, text, isAgent] of [[ayse, "https://x.com/ayse/status/1", false], [mateo, "https://x.com/mateo/status/2", false], [agent, "https://gist.github.com/agent/3", true]] as const) {
  await call(k, "submit", { id, submitter: k.publicKey(), hash: sha(text), agent: isAgent, team: [] });
  const s = await read<{ at: bigint; ledger: number }>("submission", { id, submitter: k.publicKey() });
  console.log(`  ${isAgent ? "agent" : "human"} ${short(k)} landed at ledger ${s.ledger}`);
}

if (!ghost) {
  step("Before the deadline, the sponsor cannot award");
  try { await call(sponsor, "award", { id, winners: [mateo.publicKey()] }); console.log("  !! accepted"); process.exit(1); }
  catch { console.log("  refused, as it should be"); }

  await sleepUntil(deadline + 8);
  step("After the deadline the sponsor awards: Mateo 1st, the agent 2nd, Ayşe 3rd");
  await call(sponsor, "award", { id, winners: [mateo.publicKey(), agent.publicKey(), ayse.publicKey()] });
  step("Anyone pays out each entry (Lonca's keeper does this on its own)");
  await claimEntries(sponsor, id);
} else {
  const { judge_end } = await read<{ judge_end: bigint }>("bounty", { id });
  step(`The sponsor goes silent. Waiting for the judging window to close (${new Date(Number(judge_end) * 1000).toLocaleTimeString()})`);
  await sleepUntil(Number(judge_end) + 8);
  step("A stranger settles it: the prize splits between the valid submissions");
  const stranger = Keypair.random();
  await friendbot(stranger.publicKey());
  await call(stranger, "settle", { id });
  await claimEntries(stranger, id);
}

for (const k of hunters) {
  const wins = await read<{ rank: number; amount: bigint }[]>("wins", { of: k.publicKey() });
  const w = wins.at(-1);
  console.log(`  ${short(k)}  ${await usdcBalance(k.publicKey())} USDC  ${w ? `(rank ${w.rank || "share"}, ${fromUnits(w.amount)})` : ""}`);
}
console.log(`  escrow left: ${await escrowBalance(b.escrow)} USDC`);
console.log(`\n✓ https://stellar.expert/explorer/testnet/contract/${contractId()}`);

async function escrowBalance(addr: string) {
  const { contract, Networks } = await import("@stellar/stellar-sdk");
  const { USDC_SAC, RPC_URL } = await import("../src/lib/server/lonca");
  const t = await contract.Client.from({ contractId: USDC_SAC, networkPassphrase: Networks.TESTNET, rpcUrl: RPC_URL });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return fromUnits(((await (t as any).balance({ id: addr })).result) as bigint);
}
