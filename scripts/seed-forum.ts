/**
 * Sample forum threads, so the page isn't empty on a fresh install. Authors are the seeded test
 * accounts: Lonca and payper's sponsor keys, and the owners of the sample Square projects.
 * Project names are made up. Run once: npm run seed-forum (again to refresh; it replaces samples).
 */
process.loadEnvFile(".env.local");
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
const { store } = await import("../src/lib/server/store");

const keys = JSON.parse(readFileSync("data/seed-keys.json", "utf8")) as Record<string, string>;
const pub = (s: string) => Keypair.fromSecret(s).publicKey();
const h = [...new Set(Object.entries(keys).filter(([k]) => k.startsWith("hunter")).map(([, s]) => pub(s)))];
if (h.length < 8) throw new Error("need at least 8 seeded hunter accounts; run npm run seed first");
const lonca = pub(keys["sponsor:Lonca"]), payper = pub(keys["sponsor:payper"]);
const now = Math.floor(Date.now() / 1000);
const H = 3600;

type R = { by: string; ago: number; body: string; link?: string; helpful?: string[]; solves?: boolean };
type T = { id: string; by: string; ago: number; tag: "feedback" | "testing" | "code" | "design" | "show"; title: string; body: string; link?: string; helpful?: string[]; replies: R[] };

const threads: T[] = [
  {
    id: "s-lonca-live", by: lonca, ago: 52 * H, tag: "show", title: "Lonca is live on testnet: where did you hesitate?", link: "https://loncaapp.live",
    body: "Post a bounty, enter one, or point an agent at the MCP server. We'd like to hear the exact moment you stopped and wondered what would happen next. Screenshots welcome.",
    helpful: [h[4], h[5], h[6]],
    replies: [
      { by: h[4], ago: 49 * H, body: "The 1 USDC entry bond made me pause. The bounty page explains it's refunded, but I'd put \"refunded\" next to the Enter button too, that's where I was looking.", helpful: [lonca, h[5]] },
      { by: h[5], ago: 47 * H, body: "Posting a 10-minute demo bounty is when it clicked for me: I watched the prize lock, entered from a second browser, and got paid. That might be the best first thing to show a new sponsor." },
      { by: lonca, ago: 45 * H, body: "Both fair. The stat strip on every bounty page now says the bond is refunded, and Judge mode walks through the 10-minute bounty. We'll look at the button label next." },
    ],
  },
  {
    id: "s-kumbara-test", by: h[0], ago: 40 * H, tag: "testing", title: "Need 3 testers for Kumbara's passkey sign-in on phones", link: "https://kumbara.example.app/testnet",
    body: "Kumbara is a USDC savings jar. Sign-in uses a passkey, no seed phrase. I've only tested on my own laptop. If you can, open it on a phone, create a jar and save 1 test USDC, then tell me the device, the browser, and whether anything got stuck.",
    replies: [
      { by: h[6], ago: 38 * H, body: "iPhone 15, Safari. Passkey prompt came up straight away, the jar was created, and saving 1 test USDC took about 6 seconds. No problems.", helpful: [h[0]] },
      { by: h[7], ago: 37 * H, body: "Pixel 7, Chrome. Sign-in worked, but the Save button stayed grey until I refreshed the page. After the refresh it went through.", helpful: [h[0], h[6]], solves: true },
      { by: h[0], ago: 33 * H, body: "Found it thanks to the Pixel report: the balance check ran before the USDC trustline existed, so the button never woke up. It now waits for the trustline. Thanks both!" },
    ],
  },
  {
    id: "s-fener-ttl", by: h[2], ago: 30 * H, tag: "code", title: "Code review: extend TTL on every read, or only on writes?",
    link: "https://github.com/example-fener/fener",
    body: "Fener keeps each user's watch list in persistent storage. Right now the contract calls extend_ttl on every read and every write, which feels wasteful. What do people do in practice?",
    replies: [
      { by: h[1], ago: 28 * H, solves: true, helpful: [h[2], payper],
        body: "Calling it on reads is fine, because extend_ttl(key, threshold, extend_to) only does work when the entry's remaining TTL is below the threshold. If it's above, nothing changes. So: pick a threshold, call it wherever you touch the entry, and keep config in instance storage, which you bump the same way." },
      { by: payper, ago: 26 * H, body: "Same pattern in payper. We use a threshold of about a week of ledgers (~120,960 at 5 s) and extend to about 30 days. Entries people use stay alive; abandoned ones expire on their own." },
    ],
  },
];

await store.updateForum((all) => {
  for (const [id, t] of Object.entries(all)) if (t.sample) delete all[id];
  for (const t of threads) {
    const replies = t.replies.map((r, i) => ({ id: `${t.id}-${i}`, author: r.by, body: r.body, ...(r.link ? { link: r.link } : {}), at: now - r.ago, helpful: r.helpful ?? [] }));
    const solved = t.replies.findIndex((r) => r.solves);
    all[t.id] = {
      id: t.id, author: t.by, title: t.title, body: t.body, tag: t.tag, ...(t.link ? { link: t.link } : {}), at: now - t.ago,
      replies, helpful: t.helpful ?? [], ...(solved >= 0 ? { solved: replies[solved].id } : {}), sample: true,
    };
  }
});
console.log(`forum: ${threads.length} sample threads, ${threads.reduce((n, t) => n + t.replies.length, 0)} replies`);
