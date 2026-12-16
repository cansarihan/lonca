/** The Square rules, end to end with signed requests against a running app: npm run square-flow */
process.loadEnvFile(".env.local");
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
const { store } = await import("../src/lib/server/store");
const BASE = process.env.LONCA_URL ?? "http://localhost:3100";
async function signed(kp: Keypair, body: Record<string, unknown>) {
  const a = await (await fetch(`${BASE}/api/square`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, address: kp.publicKey() }) })).json();
  if (!a.xdr) return a;
  const tx = TransactionBuilder.fromXDR(a.xdr, Networks.TESTNET); tx.sign(kp);
  return (await fetch(`${BASE}/api/square`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, address: kp.publicKey(), signed: tx.toXDR() }) })).json();
}
const ok = (c: boolean, m: string) => { console.log(c ? "PASS" : "FAIL", m); if (!c) process.exitCode = 1; };
const A = Keypair.random(), B = Keypair.random();
const proj = (name: string) => ({ op: "project", project: { name, blurb: "A test project for the Square flow.", kind: 2, links: ["https://example.org"], tasks: [{ kind: "follow", label: "Follow", url: "https://x.com/example" }, { kind: "feedback", label: "Feedback" }, { kind: "try", label: "Try", url: "https://example.org/try" }] } });

let r = await signed(A, { op: "project", project: { ...proj("Xeno").project, links: ["https://bit.ly/abc"] } });
ok(/full link/.test(r.error ?? ""), "shortened link refused: " + r.error);
r = await signed(A, proj("Alpha")); ok(r.ok, "A shares a project");
const pa = r.result;
r = await signed(B, proj("Beta")); ok(r.ok, "B shares a project");
const pb = r.result;
r = await signed(B, { op: "claim", claim: { project: pa.id, task: pa.tasks[0].id } });
ok(/Verify your GitHub/.test(r.error ?? ""), "unverified supporter refused");
await store.setGithub(A.publicKey(), "test-a-" + Date.now()); await store.setGithub(B.publicKey(), "test-b-" + Date.now());
r = await signed(A, { op: "claim", claim: { project: pa.id, task: pa.tasks[0].id } });
ok(/own project/.test(r.error ?? ""), "owner can't back own project");
r = await signed(B, { op: "claim", claim: { project: pa.id, task: pa.tasks[0].id } });
ok(r.ok && r.result.autoAt && !r.result.hold, "follow claim waits 24h");
r = await signed(B, { op: "claim", claim: { project: pa.id, task: pa.tasks[0].id } });
ok(/already/.test(r.error ?? ""), "same task twice refused");
r = await signed(B, { op: "claim", claim: { project: pa.id, task: pa.tasks[1].id, note: "too short" } });
ok(/40 characters/.test(r.error ?? ""), "short feedback refused");
r = await signed(B, { op: "claim", claim: { project: pa.id, task: pa.tasks[1].id, note: "The onboarding asked for a key before explaining why; I almost left there." } });
ok(r.ok && r.result.hold === "owner", "feedback waits for the owner");
r = await signed(A, { op: "claim", claim: { project: pb.id, task: pb.tasks[0].id } });
ok(r.ok && r.result.hold === "reciprocal", "backing someone who backs you goes to review");
const fb = Object.values((await store.square()).claims).find((c: any) => c.project === pa.id && c.task === pa.tasks[1].id) as any;
r = await signed(B, { op: "review", claim: fb.id, approve: true });
ok(/Only the project owner/.test(r.error ?? ""), "non-owner can't approve");
r = await signed(A, { op: "review", claim: fb.id, approve: true }); ok(r.ok, "owner approves feedback");
r = await signed(B, { op: "claim", claim: { project: pa.id, task: pa.tasks[2].id, note: "tx 4f9c2a tried on testnet" } });
ok(r.ok, "20-point task fits exactly under the 40 cap");
const C = Keypair.random(); await store.setGithub(C.publicKey(), "test-c-" + Date.now());
r = await signed(C, proj("Gamma")); const pc = r.result;
r = await signed(B, { op: "claim", claim: { project: pc.id, task: pc.tasks[0].id } });
ok(/40-point limit/.test(r.error ?? ""), "41st point of the day refused: " + (r.error ?? "accepted"));
r = await signed(B, { op: "feature", project: pb.id });
ok(/costs 60 points/.test(r.error ?? ""), "showcase needs 60 points");
const v = await (await fetch(`${BASE}/api/square?address=${B.publicKey()}`)).json();
ok(v.me.earned === 15 && v.me.waiting === 25 && v.me.today === 40, `B ledger earned=${v.me.earned} waiting=${v.me.waiting} today=${v.me.today}`);
// clean up the test projects
await store.updateSquare((sq: any) => { for (const id of [pa.id, pb.id, pc.id]) delete sq.projects[id]; for (const [k, c] of Object.entries(sq.claims) as any) if ([pa.id, pb.id, pc.id].includes(c.project)) delete sq.claims[k]; });
