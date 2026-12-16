/**
 * A full round of real testnet activity, so the board, Masters, transfers and bounty histories
 * show what Lonca does: sample builders get accounts and profiles, Lonca and payper post five
 * bounties, builders enter, and after the deadline the sponsors pick winners and the contract pays.
 * Every step is a real Stellar testnet transaction. Handles are made up.
 * Usage (next to a running server): npm run economy [-- http://127.0.0.1:3100]
 */
process.loadEnvFile(".env.local");
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca } from "../packages/lonca-sdk/src/index";
const { store } = await import("../src/lib/server/store");
const { friendbot, trustAndBuyUsdc, usdcBalance } = await import("../src/lib/server/testnet");
const { dripUsdc } = await import("../src/lib/server/platform");

const base = process.argv[2] ?? "http://127.0.0.1:3100";
const lonca = new Lonca(base);
const sleep = (s: number) => new Promise((ok) => setTimeout(ok, s * 1000));
const keys: Record<string, string> = existsSync("data/seed-keys.json") ? JSON.parse(readFileSync("data/seed-keys.json", "utf8")) : {};
const save = () => writeFileSync("data/seed-keys.json", JSON.stringify(keys, null, 2), { mode: 0o600 });

const PEOPLE = {
  mira: { name: "mira.writes", bio: "Explains blockchains to people who don't care about blockchains.", skills: ["Writing", "Soroban"] },
  deniz: { name: "deniz.builds", bio: "Soroban contracts by day, docs by night. Istanbul.", skills: ["Rust", "Soroban", "Writing"] },
  lucia: { name: "lucia.translates", bio: "Spanish and Portuguese localisation for dev tools.", skills: ["Spanish", "Portuguese", "Translation"] },
  arda: { name: "arda.ships", bio: "Frontend and product, ships small things fast.", skills: ["TypeScript", "Design"] },
  ayla: { name: "ayla.draws", bio: "Illustration and icon sets. Likes round characters.", skills: ["Illustration", "Design"] },
  valen: { name: "valen.dev", bio: "Full-stack, Buenos Aires. Payments and spreadsheets.", skills: ["TypeScript", "Spanish", "Design"] },
  kofi: { name: "kofi.codes", bio: "Backend engineer. Testing everything twice.", skills: ["TypeScript", "Security", "Code"] },
  tomas: { name: "tomas.sec", bio: "Breaks web apps for a living, on purpose.", skills: ["Security"] },
} as const;
type Who = keyof typeof PEOPLE;

const signers = {} as Record<Who, ReturnType<typeof Lonca.keypairSigner>>;
for (const [who, p] of Object.entries(PEOPLE) as [Who, (typeof PEOPLE)[Who]][]) {
  const k = `hunter:eco:${who}`;
  const fresh = !keys[k];
  const kp = fresh ? Keypair.random() : Keypair.fromSecret(keys[k]);
  keys[k] = kp.secret(); save();
  if (fresh) { await friendbot(kp.publicKey()); await trustAndBuyUsdc(kp, "1"); }
  const have = await usdcBalance(kp.publicKey());
  if (have < 4) await dripUsdc(kp.publicKey(), (4 - have).toFixed(2));
  await store.setProfile(kp.publicKey(), { name: p.name, bio: p.bio, skills: [...p.skills], updated: new Date().toISOString() });
  signers[who] = Lonca.keypairSigner(kp);
  console.log(`builder ${p.name} ${kp.publicKey()}`);
}

const sponsor = {
  lonca: { kp: Keypair.fromSecret(keys["sponsor:Lonca"]), name: "Lonca", url: "https://loncaapp.live" },
  payper: { kp: Keypair.fromSecret(keys["sponsor:payper"]), name: "payper", url: "https://payper.live" },
};
// Listed bounties close after 10 minutes at the shortest (the live-demo setting).
const MINUTES = 10;

const ROUND = [
  { by: "lonca", title: "Explain Soroban storage TTL in a short thread", category: "content", prizes: [40, 20, 10], skills: ["Writing", "Soroban"],
    description: "Most new Soroban developers meet TTL as an error. Explain what it is, why entries expire, and how extend_ttl's threshold works, for someone who has written one contract.",
    requirements: ["6 to 10 posts on X or Bluesky", "One code snippet", "English, Spanish or Turkish"],
    entries: { mira: "Thread, 8 posts: TTL as a library loan, then archival, then extend_ttl(key, threshold, extend_to) with a worked example of when it actually bumps.", deniz: "9 posts with a diagram of persistent vs instance vs temporary storage and the ledger math for a one-week threshold.", lucia: "Thread in Spanish, 7 posts, with a glossary at the end for terms we keep in English.", arda: "6 posts, light on code, aimed at frontend devs calling a contract for the first time." },
    winners: ["mira", "deniz", "lucia"] as Who[] },
  { by: "lonca", title: "Illustrate the three steps of a Lonca bounty", category: "design", prizes: [60, 25], skills: ["Illustration", "Design"],
    description: "Three spot illustrations for the landing page: post the work, the guild enters, the contract pays. Use the mascot from public/mascot; green on ink is the brand pair.",
    requirements: ["Three SVGs", "Readable at 160 px", "Light and dark versions"],
    entries: { ayla: "Three scenes with the mascot: pinning a work order, a small crowd at a board, a coin dropping into a hand. SVG, light and dark.", valen: "Isometric set: a notice board, a queue of mascots, an escrow box opening. Works at 160 px.", arda: "Flat icons rather than scenes, in case the page needs something quieter." },
    winners: ["ayla", "valen"] as Who[] },
  { by: "lonca", title: "Translate the agent guide into Spanish", category: "content", prizes: [35], skills: ["Spanish", "Translation"],
    description: "The /agents page explains how an AI agent connects over MCP and enters bounties. Translate it into Spanish for LatAm builders, keeping tool names in English.",
    requirements: ["Every paragraph translated", "Tool and field names left in English"],
    entries: { lucia: "Full translation, reviewed by a second native speaker, with tool names kept in English and a note on 'escrow' vs 'depósito en garantía'.", valen: "Translation in Rioplatense Spanish, plus two screenshots marked where the UI text would change." },
    winners: ["lucia"] as Who[] },
  { by: "payper", title: "CSV export for paid invoices", category: "code", prizes: [70, 30], skills: ["TypeScript", "Code"],
    description: "Freelancers want their paid invoices in a spreadsheet for their accountant. Add a CSV export with date, client, amount, currency and the Stellar transaction hash.",
    requirements: ["Pull request with tests", "Dates in ISO 8601", "Handles commas in client names"],
    entries: { kofi: "Streams the CSV instead of building it in memory, quotes every field, adds tests for commas, quotes and new lines in client names.", deniz: "Export with a date range picker and a link column to stellar.expert for each payment.", arda: "Quick version: a button that downloads the current list as CSV." },
    winners: ["kofi", "deniz"] as Who[] },
  { by: "payper", title: "Break payper's checkout", category: "bug", prizes: [120, 50, 20], skills: ["Security"],
    description: "Find what goes wrong between an invoice link and a paid invoice: amounts, currencies, expired quotes, double payments. Critical, High and Medium tiers.",
    requirements: ["Steps to reproduce on testnet", "What you expected and what happened"],
    entries: { tomas: "High: an expired SEP-38 quote can still be accepted if the page stays open, so the payer pays the old rate.", kofi: "Medium: the amount field accepts 8 decimals while USDC on Stellar has 7, so the last digit is silently dropped." },
    winners: ["tomas", "kofi"] as Who[], places: [1, 2] },
] as const;

const need = { lonca: 0, payper: 0 };
for (const b of ROUND) need[b.by] += b.prizes.reduce((a, p) => a + p, 0);
for (const s of ["lonca", "payper"] as const) {
  const short = need[s] - await usdcBalance(sponsor[s].kp.publicKey());
  if (short > 0) await dripUsdc(sponsor[s].kp.publicKey(), short.toFixed(2));
  console.log(`${sponsor[s].name} has the ${need[s]} USDC its prizes need`);
}

const posted: { id: number; b: (typeof ROUND)[number] }[] = [];
for (const b of ROUND) {
  const s = sponsor[b.by];
  const r = await lonca.post(Lonca.keypairSigner(s.kp), {
    title: b.title, category: b.category, prizes: [...b.prizes], days: MINUTES / 1440, allowAgents: true,
    brief: { sponsorName: s.name, sponsorUrl: s.url, description: b.description, requirements: [...b.requirements], skills: [...b.skills] },
  });
  if (!("id" in r)) throw new Error("posting needs approval; use a single-signer sponsor");
  posted.push({ id: r.id, b });
  console.log(`#${r.id} ${b.title} (${b.prizes.join("/")} USDC)`);
  for (const [who, note] of Object.entries(b.entries) as [Who, string][]) {
    await lonca.enter(signers[who], r.id, { note });
    console.log(`   ${PEOPLE[who].name} entered`);
  }
}

const close = Math.max(...await Promise.all(posted.map(async (p) => new Date((await lonca.bounty(p.id)).entries_close).getTime())));
console.log(`waiting ${Math.round((close - Date.now()) / 1000)} s for entries to close`);
await sleep(Math.max(0, (close - Date.now()) / 1000) + 10);

for (const { id, b } of posted) {
  const s = Lonca.keypairSigner(sponsor[b.by].kp);
  const winners = b.winners.map((w) => signers[w].address);
  await lonca.award(s, id, winners, "places" in b ? [...b.places] : undefined);
  console.log(`#${id} paid: ${b.winners.map((w) => PEOPLE[w].name).join(", ")}  ${base}/b/${id}`);
}
console.log("done");
