/**
 * Sample projects for the Square, so the page isn't empty on a fresh install.
 * Names are made up; owners and supporters are the seeded test accounts. Run once: npm run seed-square
 */
process.loadEnvFile(".env.local");
import { readFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
const { store } = await import("../src/lib/server/store");

const keys = JSON.parse(readFileSync("data/seed-keys.json", "utf8")) as Record<string, string>;
const hunters = [...new Set(Object.entries(keys).filter(([k]) => k.startsWith("hunter")).map(([, s]) => Keypair.fromSecret(s).publicKey()))];
const now = Math.floor(Date.now() / 1000);
const H = 3600;

// Sample showcase slots run through judging and demo day (fixed dates, not relative to the seed).
const projects: { id: string; owner: string; name: string; kind: number; blurb: string; links: string[]; age: number; featured?: string; tasks: { kind: string; label: string; url?: string }[] }[] = [
  { id: "kumbara", owner: hunters[0], name: "Kumbara", kind: 2, blurb: "A USDC savings jar on Stellar: set a goal, sign in with a passkey, and watch it fill.", links: ["https://github.com/example-kumbara/kumbara", "https://kumbara.example.app"], age: 30 * H, featured: "2026-12-31T20:00:00Z",
    tasks: [{ kind: "try", label: "Save 1 test USDC into a jar", url: "https://kumbara.example.app/testnet" }, { kind: "feedback", label: "Tell us what confused you" }, { kind: "follow", label: "Follow Kumbara on X", url: "https://x.com/kumbara_example" }] },
  { id: "pusula", owner: hunters[1], name: "Pusula Docs", kind: 0, blurb: "Plain-language Soroban guides in Turkish and Spanish, written by people who just learned it.", links: ["https://pusula-docs.example.org"], age: 20 * H, featured: "2026-12-30T22:00:00Z",
    tasks: [{ kind: "feedback", label: "Review the storage TTL guide", url: "https://pusula-docs.example.org/ttl" }, { kind: "join", label: "Join the reader group", url: "https://discord.com/invite/pusula-example" }] },
  { id: "fener", owner: hunters[2], name: "Fener", kind: 3, blurb: "A watchtower for Soroban contracts: alerts you when a contract you use changes its code.", links: ["https://github.com/example-fener/fener"], age: 10 * H, featured: "2026-12-30T16:00:00Z",
    tasks: [{ kind: "try", label: "Watch one testnet contract", url: "https://fener.example.dev" }, { kind: "feedback", label: "Which alerts would you want?" }, { kind: "follow", label: "Star the repo", url: "https://github.com/example-fener/fener" }] },
  { id: "kervan", owner: hunters[3], name: "Kervan Stickers", kind: 1, blurb: "An open sticker pack for Stellar meetups. Free to print, free to remix.", links: ["https://kervan-stickers.example.art"], age: 4 * H,
    tasks: [{ kind: "feedback", label: "Pick your favourite sticker and say why" }, { kind: "follow", label: "Follow the artist", url: "https://x.com/kervan_example" }] },
];

await store.updateSquare((sq) => {
  for (const p of projects) {
    sq.projects[p.id] = {
      id: p.id, owner: p.owner, name: p.name, blurb: p.blurb, kind: p.kind, links: p.links, sample: true,
      tasks: p.tasks.map((t, i) => ({ id: `${p.id}-${i}`, kind: t.kind as "try", label: t.label, ...(t.url ? { url: t.url } : {}) })),
      createdAt: now - p.age, ...(p.featured ? { featuredUntil: Math.floor(Date.parse(p.featured) / 1000) } : {}),
    };
  }
  // A few finished supports, so backers and recent supporters show up.
  const support: [string, number, number][] = [["kumbara-0", 4, 26], ["kumbara-1", 5, 20], ["pusula-0", 6, 15], ["kumbara-0", 7, 8], ["fener-1", 4, 6], ["pusula-1", 8, 3], ["fener-0", 5, 2]];
  for (const [task, who, hoursAgo] of support) {
    const project = task.split("-")[0];
    const supporter = hunters[who % hunters.length];
    const id = `seed-${task}-${who}`;
    sq.claims[id] = { id, project, task, supporter, at: now - hoursAgo * H, status: "approved" };
  }
});
console.log(`Square: ${projects.length} sample projects`);
