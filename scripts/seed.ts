/**
 * Opens the first real bounties on testnet: the team's own projects, Lonca and payper.
 * Sponsor and hunter keys go to data/seed-keys.json (git-ignored) so they can award later.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
process.loadEnvFile(".env.local");
const { friendbot, trustAndBuyUsdc, usdcBalance } = await import("../src/lib/server/testnet");
const { dripUsdc, platform } = await import("../src/lib/server/platform");
const { call, usdc, Kind, contractId } = await import("../src/lib/server/lonca");
const { store } = await import("../src/lib/server/store");

const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);
const sha = (s: string) => createHash("sha256").update(s).digest();

type Seed = {
  sponsor: "lonca" | "payper"; title: string; kind: Kind; prizes: number[]; days: number; agents: boolean;
  description: string; requirements: string[]; skills: string[];
  subs?: { link: string; agentName?: string }[];
};
const SEEDS: Seed[] = [
  {
    sponsor: "lonca", title: "Write a thread on how Lonca locks a prize before you start", kind: Kind.Content,
    prizes: [15, 8, 2], days: 6, agents: true,
    description: "Explain, for someone who has never used Soroban, why a Lonca bounty cannot exist without its prize already in escrow, and what happens if a sponsor never picks a winner.",
    requirements: ["X or Bluesky thread, 6 to 12 posts", "Link the escrow of a live bounty on stellar.expert", "English, Spanish or Turkish"],
    skills: ["Writing", "Stellar"],
    subs: [{ link: "https://x.com/" }, { link: "https://bsky.app/" }, { link: "https://gist.github.com/", agentName: "scribe" }],
  },
  {
    sponsor: "lonca", title: "Design a sticker set around the Lonca mascot", kind: Kind.Design,
    prizes: [20, 10], days: 8, agents: false,
    description: "Six stickers of the round-headed Lonca mascot: running, holding a prize, wearing a fez, whatever you like. The art is in public/mascot in the repo. Green on ink is the brand pair; anything else is yours to decide.",
    requirements: ["Six stickers, SVG and PNG", "Readable at 3 cm", "Figma link or a zip"],
    skills: ["Illustration", "Brand"],
    subs: [{ link: "https://www.figma.com/" }],
  },
  {
    sponsor: "lonca", title: "Translate Lonca into Spanish and Portuguese", kind: Kind.Code,
    prizes: [25], days: 5, agents: true,
    description: "The interface strings live in one file. Add es and pt-BR, keep the tone plain, and open a pull request against cansarihan/lonca.",
    requirements: ["Merged pull request", "Every string translated, none machine-left in English"],
    skills: ["Spanish", "Portuguese", "TypeScript"],
    subs: [{ link: "https://github.com/cansarihan/lonca/pull/", agentName: "polyglot" }],
  },
  {
    sponsor: "lonca", title: "Move a prize outside the rules", kind: Kind.Bug,
    prizes: [50, 25], days: 10, agents: true,
    description: "Get USDC out of a Lonca escrow by any path other than award or settle, or pay a winner who did not submit. Reports are sealed to the sponsor; only the hash goes on chain, so the first finder is provable.",
    requirements: ["Working proof of concept on testnet", "Sealed report through the bounty page"],
    skills: ["Rust", "Soroban", "Security"],
    subs: [{ link: "sealed" }, { link: "sealed", agentName: "auditor" }],
  },
  {
    sponsor: "payper", title: "Record a 60-second walkthrough of payper's invoice flow", kind: Kind.Content,
    prizes: [12, 5], days: 4, agents: false,
    description: "Show an invoice going from acknowledged to funded to settled on testnet, in one take, with your voice over it.",
    requirements: ["Under 75 seconds", "Real testnet transactions on screen"],
    skills: ["Video"],
  },
  {
    sponsor: "payper", title: "Ship a SEP-38 quote widget for payper", kind: Kind.Code,
    prizes: [30], days: 9, agents: true,
    description: "A small component that asks the anchor for a firm quote and shows how long it holds. It should fail loudly when the anchor does not answer.",
    requirements: ["Merged pull request", "Handles expired quotes"],
    skills: ["TypeScript", "SEP-38"],
  },
];

// SEED_ONLY="part of a title" posts just the matching bounties, e.g. to replace one.
const PICK = process.env.SEED_ONLY ? SEEDS.filter((b) => b.title.includes(process.env.SEED_ONLY!)) : SEEDS;
if (!PICK.length) throw new Error(`no seed bounty matches "${process.env.SEED_ONLY}"`);

const SPONSORS = { lonca: { name: "Lonca", url: "https://github.com/cansarihan/lonca" }, payper: { name: "payper", url: "https://payper.live" } };
const total = PICK.reduce((s, b) => s + b.prizes.reduce((a, p) => a + p, 0), 0);
const float = await usdcBalance(platform().publicKey());
console.log(`contract ${contractId()}  prizes ${total} USDC  platform float ${float} USDC`);
if (float < total + 5) throw new Error(`platform float too low: need ${total + 5} USDC`);

// Sponsor accounts are kept across redeploys: their SEP-1 domains (loncaapp.live, payper.live)
// name these addresses, so a new key would lose the verified badge.
const keys: Record<string, string> = existsSync("data/seed-keys.json") ? JSON.parse(readFileSync("data/seed-keys.json", "utf8")) : {};
const sponsorKp: Record<string, Keypair> = {};
for (const [slug, s] of Object.entries(SPONSORS)) {
  const known = keys[`sponsor:${s.name}`];
  const kp = known ? Keypair.fromSecret(known) : Keypair.random();
  sponsorKp[slug] = kp;
  keys[`sponsor:${s.name}`] = kp.secret();
  if (!known) {
    await friendbot(kp.publicKey());
    await trustAndBuyUsdc(kp, "1");
  }
  const need = PICK.filter((b) => b.sponsor === slug).reduce((t, b) => t + b.prizes.reduce((a, p) => a + p, 0), 0);
  if (need > 0) await dripUsdc(kp.publicKey(), String(need));
  console.log(`sponsor ${s.name} ${kp.publicKey()} funded with ${need} USDC`);
}

for (const b of PICK) {
  const kp = sponsorKp[b.sponsor];
  const meta = { sponsorName: SPONSORS[b.sponsor].name, sponsorUrl: SPONSORS[b.sponsor].url, description: b.description, requirements: b.requirements, skills: b.skills };
  const { result: id } = await call<bigint>(kp, "create_bounty", {
    sponsor: kp.publicKey(), kind: b.kind, title: b.title,
    brief: sha(JSON.stringify(meta)), prizes: b.prizes.map(usdc),
    deadline: BigInt(now() + b.days * DAY), allow_agents: b.agents, currency: undefined,
  });
  await store.setBounty(contractId(), id, meta);
  console.log(`#${id} ${b.title}`);
  for (const s of b.subs ?? []) {
    const h = Keypair.random();
    keys[`hunter:${id}:${h.publicKey().slice(0, 6)}`] = h.secret();
    await friendbot(h.publicKey());
    await trustAndBuyUsdc(h, "1");
    const link = s.link === "sealed" ? undefined : s.link + h.publicKey().slice(0, 8).toLowerCase();
    await call(h, "submit", { id, submitter: h.publicKey(), hash: sha(link ?? h.publicKey()), agent: Boolean(s.agentName), team: [] });
    await store.setSubmission(contractId(), id, h.publicKey(), { link, agentName: s.agentName });
    console.log(`   ${s.agentName ? `agent ${s.agentName}` : "human"} submitted`);
  }
}
mkdirSync("data", { recursive: true });
writeFileSync("data/seed-keys.json", JSON.stringify(keys, null, 2), { mode: 0o600 });
console.log("done");
