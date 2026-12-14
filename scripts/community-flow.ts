/**
 * Questions and people's-choice votes on testnet: a 3-minute unlisted bounty, two entries,
 * a question and the sponsor's answer, then votes once entries close, with the refusals.
 * Usage: npm run community-flow [-- http://localhost:3100]
 */
import { Keypair } from "@stellar/stellar-sdk";
import { Lonca, type Signer } from "../packages/lonca-sdk/src/index";

const base = process.argv[2] ?? "http://localhost:3100";
const lonca = new Lonca(base);
const [sponsor, a, b, fan] = [0, 1, 2, 3].map(() => Lonca.keypairSigner(Keypair.random()));

async function signed(signer: Signer, path: string, body: object) {
  const call = async (extra: object) => {
    const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, address: signer.address, ...extra }) });
    return { ok: r.ok, ...(await r.json()) };
  };
  const first = await call({});
  if (!first.ok) return first;
  return call({ signed: await signer.sign(first.xdr) });
}
const expectRefusal = async (what: string, p: Promise<{ ok: boolean; error?: string }>) => {
  const r = await p;
  if (r.ok) throw new Error(`${what} should have been refused`);
  console.log(`refused (${what}): ${r.error}`);
};

await lonca.ready(sponsor, 30);
const posted = await lonca.post(sponsor, {
  title: "Community test: name Lonca's mascot", category: "content", prizes: [2], days: 3 / 1440, allowAgents: false, unlisted: true,
  brief: { sponsorName: "community-flow", description: "Posted by scripts/community-flow.ts.", requirements: ["A name"], skills: [] },
});
if (!("id" in posted)) throw new Error("unexpected approval");
const id = posted.id;
console.log("posted", id);

const asked = await signed(a, `/api/questions/${id}`, { text: "Can the name be in Turkish?" });
console.log("asked", asked.ok);
await expectRefusal("answer from a non-sponsor", signed(b, `/api/questions/${id}`, { text: "Yes", answers: asked.questions[0].id }));
const answered = await signed(sponsor, `/api/questions/${id}`, { text: "Any language, as long as it's easy to say.", answers: asked.questions[0].id });
console.log("answered:", answered.questions[0].answer);

for (const [who, note] of [[a, "Usta"], [b, "Kanca"]] as const) { await lonca.ready(who); await lonca.enter(who, id, { note }); }
await lonca.ready(fan);
await expectRefusal("vote before close", signed(fan, `/api/votes/${id}`, { entrant: a.address }));

const close = (await lonca.bounty(id)).entries_close;
const wait = new Date(close).getTime() - Date.now() + 8000;
console.log(`waiting ${Math.round(wait / 1000)}s for entries to close`);
await new Promise((r) => setTimeout(r, Math.max(0, wait)));

await expectRefusal("vote for yourself", signed(a, `/api/votes/${id}`, { entrant: a.address }));
await expectRefusal("sponsor vote", signed(sponsor, `/api/votes/${id}`, { entrant: a.address }));
const v1 = await signed(fan, `/api/votes/${id}`, { entrant: a.address });
const v2 = await signed(b, `/api/votes/${id}`, { entrant: a.address });
const v3 = await signed(fan, `/api/votes/${id}`, { entrant: b.address });
console.log("votes:", v1.ok, v2.ok, v3.ok, Object.keys(v3.votes).length === 2 ? "one vote per account, changeable" : v3.votes);
console.log(`${base}/b/${id}`);
