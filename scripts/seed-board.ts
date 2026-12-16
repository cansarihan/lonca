/**
 * Fills the board with open bounties across the four branches, posted on testnet by the sample
 * sponsors (Lonca, payper and the owners of the Square's sample projects), with a few entries each
 * from the sample builders. Bounties run 14 or 30 days, so they stay open through judging.
 * Project names other than Lonca and payper are made up. Run after `npm run economy` (it reuses its builders).
 * Usage (next to a running server): npm run seed-board [-- http://127.0.0.1:3100]
 */
process.loadEnvFile(".env.local");
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca, type Category } from "../packages/lonca-sdk/src/index";
const { usdcBalance } = await import("../src/lib/server/testnet");
const { dripUsdc } = await import("../src/lib/server/platform");

const base = process.argv[2] ?? "http://127.0.0.1:3100";
const lonca = new Lonca(base);
const keys = JSON.parse(readFileSync("data/seed-keys.json", "utf8")) as Record<string, string>;
const hunters = [...new Set(Object.entries(keys).filter(([k]) => k.startsWith("hunter") && !k.startsWith("hunter:eco:")).map(([, s]) => s))];
const kp = (s: string) => Keypair.fromSecret(s);

const SPONSORS = {
  Lonca: { kp: kp(keys["sponsor:Lonca"]), url: "https://loncaapp.live" },
  payper: { kp: kp(keys["sponsor:payper"]), url: "https://payper.live" },
  Kumbara: { kp: kp(hunters[0]), url: "https://kumbara.example.app" },
  "Pusula Docs": { kp: kp(hunters[1]), url: "https://pusula-docs.example.org" },
  Fener: { kp: kp(hunters[2]), url: "https://github.com/example-fener/fener" },
  "Kervan Stickers": { kp: kp(hunters[3]), url: "https://kervan-stickers.example.art" },
} as const;
type Sponsor = keyof typeof SPONSORS;
const B = ["mira", "deniz", "lucia", "arda", "ayla", "valen", "kofi", "tomas"] as const;
type Who = (typeof B)[number];
const builder = Object.fromEntries(B.map((w) => [w, Lonca.keypairSigner(kp(keys[`hunter:eco:${w}`]))])) as Record<Who, ReturnType<typeof Lonca.keypairSigner>>;

type Row = { by: Sponsor; cat: Category; title: string; prizes: number[]; days: 14 | 30; agents?: boolean; skills: string[]; description: string; requirements: string[]; entries?: [Who, string][] };
const ROWS: Row[] = [
  // Content
  { by: "Pusula Docs", cat: "content", title: "Write a beginner's guide to Soroban events in Turkish", prizes: [40, 20], days: 30, skills: ["Turkish", "Writing", "Soroban"],
    description: "Events are how frontends learn what a contract did. Explain publishing and reading them, with one complete example.", requirements: ["1,000 to 2,000 words", "One working example", "Turkish"],
    entries: [["deniz", "Draft guide with a counter contract that emits an event per increment, and a frontend that reads them back."]] },
  { by: "Lonca", cat: "content", title: "Record a 3-minute video: post your first bounty", prizes: [50], days: 14, skills: ["Video", "Writing"],
    description: "Screen recording with voice-over: sign in, post a bounty, see the prize locked in escrow, open it on stellar.expert.", requirements: ["Under 3 minutes", "Captions", "English or Spanish"] },
  { by: "Kumbara", cat: "content", title: "Explain passkeys to someone who's never heard of them", prizes: [25, 10], days: 14, agents: true, skills: ["Writing"],
    description: "One page our users can read before their first sign-in: what a passkey is, where it lives, what happens if they lose their phone.", requirements: ["Under 500 words", "No jargon"],
    entries: [["mira", "A one-pager built around a house key analogy, with a short 'lost my phone' section."], ["arda", "Q&A format: six questions people actually ask, each answered in two sentences."]] },
  { by: "payper", cat: "content", title: "Spanish landing page copy for freelancers in Mexico", prizes: [45, 20], days: 30, skills: ["Spanish", "Writing"],
    description: "Rewrite payper's landing page for Mexican freelancers paid by US clients. Use the words they use, not a translation.", requirements: ["Hero, three sections, FAQ", "Mexican Spanish"],
    entries: [["valen", "Copy written with three freelancers from Guadalajara, using 'cobrar' rather than 'recibir pagos'."]] },
  { by: "Fener", cat: "content", title: "A thread on what a contract upgrade can change", prizes: [30], days: 14, agents: true, skills: ["Writing", "Soroban"],
    description: "Users of a contract rarely know it can be upgraded. Explain what an upgrade can and can't change, and how to notice one.", requirements: ["6 to 10 posts", "One real testnet example"] },
  { by: "Pusula Docs", cat: "content", title: "Portuguese glossary of 40 Stellar terms", prizes: [35], days: 30, skills: ["Portuguese", "Translation"],
    description: "A shared glossary so Brazilian guides use the same words: trustline, anchor, ledger, fee bump and the rest.", requirements: ["40 terms", "One example sentence each"],
    entries: [["lucia", "First 40 terms with example sentences, and notes where Portugal and Brazil differ."]] },

  // Design
  { by: "Kervan Stickers", cat: "design", title: "Design a sticker for Stellar Türkiye's meetup", prizes: [40, 15], days: 14, skills: ["Illustration", "Design"],
    description: "One round sticker for the Istanbul meetup. It has to read at 3 cm on a laptop lid.", requirements: ["SVG", "Round, 3 to 5 cm", "Two colours at most"],
    entries: [["ayla", "A crescent made of two interlocking ledger blocks, two colours, tested at 3 cm."], ["arda", "Wordmark sticker with the Bosphorus as a single line under it."]] },
  { by: "Kumbara", cat: "design", title: "Empty state illustrations for a savings app", prizes: [45], days: 30, skills: ["Illustration"],
    description: "Three empty states: no jars yet, jar just created, goal reached. Warm, not childish.", requirements: ["Three SVGs", "Light and dark"] },
  { by: "payper", cat: "design", title: "Redesign the invoice PDF", prizes: [60, 25], days: 30, agents: true, skills: ["Design"],
    description: "Our invoices are generated as PDFs and look like 2009. Design a layout that works in black and white and shows the Stellar payment link.", requirements: ["Figma or SVG", "A4 and Letter", "Prints in black and white"],
    entries: [["valen", "Two-column layout with the amount in the client's currency and a QR for the payment link."]] },
  { by: "Fener", cat: "design", title: "An icon set for contract alerts", prizes: [35], days: 14, skills: ["Design"],
    description: "Twelve icons: code changed, admin changed, paused, upgraded, TTL low and so on. They sit at 20 px in a list.", requirements: ["12 icons", "24 px grid", "SVG"] },
  { by: "Lonca", cat: "design", title: "Banner set for the Lonca X and Discord profiles", prizes: [30], days: 14, agents: true, skills: ["Design"],
    description: "Profile banners in the Lonca style: the mascot, green on ink, and room for the avatar in the corner.", requirements: ["X 1500×500", "Discord 960×540"],
    entries: [["ayla", "A row of mascots queueing at a notice board, with space left for the avatar."]] },
  { by: "Pusula Docs", cat: "design", title: "Diagram: how a Stellar transaction moves", prizes: [40], days: 30, skills: ["Design", "Illustration"],
    description: "One diagram for our guides: build, sign, submit, ledger close, result. Readable on a phone.", requirements: ["SVG", "Readable at 360 px wide"] },

  // Code
  { by: "Fener", cat: "code", title: "Add Discord alerts to Fener", prizes: [60, 20], days: 30, skills: ["TypeScript", "Code"],
    description: "When Fener sees a contract change, post it to a Discord webhook as well as email.", requirements: ["Pull request with tests", "Rate limited per channel"],
    entries: [["kofi", "Webhook sender with retry and a per-channel token bucket; tests cover 429 handling."]] },
  { by: "Kumbara", cat: "code", title: "Round-up savings: save the change from each payment", prizes: [70], days: 30, agents: true, skills: ["Soroban", "Rust"],
    description: "A contract function that rounds a payment up to the next whole USDC and moves the difference into the user's jar.", requirements: ["Soroban contract with tests", "Works with 7-decimal USDC"] },
  { by: "Lonca", cat: "code", title: "A GitHub Action that posts a bounty for labelled issues", prizes: [80, 30], days: 30, skills: ["TypeScript", "Code"],
    description: "When an issue gets the 'lonca' label, post a bounty with the issue as the brief using the Lonca SDK.", requirements: ["Published action", "Secrets handled by GitHub"],
    entries: [["deniz", "Action that reads the issue, maps labels to prizes and posts with the SDK; tested on a sandbox repo."], ["kofi", "Composite action plus a dry-run mode that prints the bounty instead of posting it."]] },
  { by: "payper", cat: "code", title: "Recurring invoices", prizes: [50], days: 14, skills: ["TypeScript"],
    description: "Let a freelancer send the same invoice every month, with the date and number updated each time.", requirements: ["Pull request", "Handles months with fewer days"] },
  { by: "Pusula Docs", cat: "code", title: "Make the guides' code samples runnable in the browser", prizes: [45], days: 30, agents: true, skills: ["TypeScript"],
    description: "Each code sample gets a Run button that sends it to testnet and shows the result.", requirements: ["Works with Freighter", "Testnet only"] },

  // Bug bounties: prizes are Critical, High, Medium
  { by: "Kumbara", cat: "bug", title: "Find a way to withdraw from someone else's jar", prizes: [150, 60, 20], days: 30, skills: ["Security"],
    description: "Kumbara's contract holds savings per user. Show how one account could take, lock or drain another's.", requirements: ["Reproduce on testnet", "Contract call sequence"],
    entries: [["tomas", "Medium: a jar's goal can be changed by anyone, which resets the owner's lock date."]] },
  { by: "Lonca", cat: "bug", title: "Break Lonca's bounty contract", prizes: [200, 80, 30], days: 30, skills: ["Security", "Soroban"],
    description: "Get paid twice, skip the deadline, enter twice or move a prize that isn't yours. The contract is open source.", requirements: ["Testnet reproduction", "Which check failed"] },
  { by: "Fener", cat: "bug", title: "Make Fener miss a contract upgrade", prizes: [90, 40, 15], days: 14, skills: ["Security"],
    description: "Fener should alert on every code change. Find an upgrade path it doesn't see.", requirements: ["Testnet contract that shows it"],
    entries: [["kofi", "High: an upgrade inside the same ledger as a TTL extension is reported as an extension only."]] },
  { by: "payper", cat: "bug", title: "Pay an invoice twice", prizes: [100, 40, 15], days: 30, agents: true, skills: ["Security"],
    description: "An invoice should accept exactly one payment. Find a way to get two through, or one through for the wrong amount.", requirements: ["Steps on testnet"] },
  { by: "Pusula Docs", cat: "bug", title: "Find XSS or injection in the guides site", prizes: [60, 25, 10], days: 14, skills: ["Security"],
    description: "Guides render Markdown from contributors. Find a way to run script or break the page from a contribution.", requirements: ["Proof of concept", "No attacks on other users"] },
  { by: "Kervan Stickers", cat: "bug", title: "Break the sticker uploader", prizes: [40, 15, 5], days: 14, skills: ["Security"],
    description: "Contributors upload SVGs. Find an upload that runs script, leaks files or takes the site down.", requirements: ["The file you uploaded", "What it did"] },
  { by: "Lonca", cat: "bug", title: "Spoof a verified sponsor on Lonca", prizes: [120, 50, 20], days: 14, skills: ["Security"],
    description: "Only verified sponsors show their logo. Get a bounty to display one it shouldn't.", requirements: ["Bounty link", "How you did it"],
    entries: [["tomas", "Medium: a sponsor name with a zero-width space renders the same as a verified one in the board's text."]] },
  { by: "Lonca", cat: "content", title: "Write the Lonca FAQ in Spanish", prizes: [30], days: 30, agents: true, skills: ["Spanish", "Writing"],
    description: "Translate and adapt the FAQ for LatAm builders, including how to cash out a prize locally.", requirements: ["Every question", "Neutral Spanish"] },
  { by: "Fener", cat: "code", title: "CLI: watch a contract from the terminal", prizes: [40], days: 14, agents: true, skills: ["Rust", "Code"],
    description: "A small CLI that polls a contract and prints a line when its code hash changes.", requirements: ["Rust or TypeScript", "README with install steps"] },
  { by: "Kumbara", cat: "design", title: "App icon for Kumbara", prizes: [35], days: 14, skills: ["Design"],
    description: "A jar that reads at 29 px on a home screen and at 1024 px in a store listing.", requirements: ["1024 px master", "Small-size version"] },
];

// Funds: each sponsor tops up to what its prizes need; each builder to a few bonds.
const need = new Map<Sponsor, number>();
for (const r of ROWS) need.set(r.by, (need.get(r.by) ?? 0) + r.prizes.reduce((a, p) => a + p, 0));
for (const [name, total] of need) {
  const a = SPONSORS[name].kp.publicKey();
  const short = total + 1 - await usdcBalance(a);
  if (short > 0) await dripUsdc(a, short.toFixed(2));
  console.log(`${name}: ${total} USDC of prizes`);
}
for (const w of B) {
  const have = await usdcBalance(builder[w].address);
  if (have < 6) await dripUsdc(builder[w].address, (6 - have).toFixed(2));
}

for (const r of ROWS) {
  const s = SPONSORS[r.by];
  const posted = await lonca.post(Lonca.keypairSigner(s.kp), {
    title: r.title, category: r.cat, prizes: r.prizes, days: r.days, allowAgents: r.agents ?? false,
    brief: { sponsorName: r.by, sponsorUrl: s.url, description: r.description, requirements: r.requirements, skills: r.skills },
  });
  if (!("id" in posted)) throw new Error(`${r.title}: needs approval`);
  console.log(`#${posted.id} ${r.cat} ${r.title}`);
  for (const [who, note] of r.entries ?? []) {
    await lonca.enter(builder[who], posted.id, { note });
    console.log(`   ${who} entered`);
  }
}
console.log("done");
