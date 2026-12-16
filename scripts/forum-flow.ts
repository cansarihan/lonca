// End-to-end check of the forum against a local server: post, reply, helpful, solve, and the rules.
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";
import { readFileSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3100";
const keys = Object.entries(JSON.parse(readFileSync("data/seed-keys.json", "utf8")) as Record<string, string>).filter(([k]) => k.startsWith("hunter")).map(([, v]) => Keypair.fromSecret(v));
const [asker, helper] = keys;
let fails = 0;
const ok = (c: unknown, m: string) => { console.log(`${c ? "ok  " : "FAIL"} ${m}`); if (!c) fails++; };

async function signed(kp: Keypair, body: Record<string, unknown>) {
  const post = (b: Record<string, unknown>) => fetch(`${BASE}/api/forum`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...b, address: kp.publicKey() }) }).then(async (r) => ({ status: r.status, json: await r.json() }));
  const first = await post(body);
  if (!first.json.xdr) return first;
  const tx = TransactionBuilder.fromXDR(first.json.xdr, Networks.TESTNET);
  tx.sign(kp);
  return post({ ...body, signed: tx.toXDR() });
}

const bad = await signed(asker, { op: "thread", thread: { title: "short", body: "x", tag: "feedback" } });
ok(bad.status === 400, `rejects a too-short post: ${bad.json.error}`);
const short = await signed(asker, { op: "thread", thread: { title: "Need testers for a savings app", body: "A Soroban app that rounds up payments into a savings vault. Looking for three people to try deposit and withdraw on testnet.", tag: "testing", link: "https://bit.ly/abc" } });
ok(short.status === 400, `rejects a shortened link: ${short.json.error}`);
const t = await signed(asker, { op: "thread", thread: { title: "Need testers for a savings app", body: "A Soroban app that rounds up payments into a savings vault. Looking for three people to try deposit and withdraw on testnet.", tag: "testing", link: "https://github.com/example/roundup" } });
ok(t.status === 200 && t.json.result?.id, "posts a thread");
const id = t.json.result.id as string;
const r = await signed(helper, { op: "reply", reply: { thread: id, body: "Tried it: deposit works, withdraw fails when the vault is empty. Error is clear though." } });
ok(r.status === 200, "a builder replies");
const selfHelp = await signed(asker, { op: "helpful", thread: id });
ok(selfHelp.status === 400, "can't mark your own post helpful");
const h = await signed(asker, { op: "helpful", thread: id, reply: r.json.result.id });
ok(h.status === 200 && h.json.result.helpful === 1, "asker marks the reply helpful");
const stranger = await signed(helper, { op: "solve", thread: id, reply: r.json.result.id });
ok(stranger.status === 400, "only the asker can mark solved");
const s = await signed(asker, { op: "solve", thread: id, reply: r.json.result.id });
ok(s.status === 200 && s.json.result.solved === r.json.result.id, "asker marks it solved");
const view = await fetch(`${BASE}/api/forum?id=${id}`).then((x) => x.json());
ok(view.replies.length === 1 && view.solved === r.json.result.id, "thread shows the reply as the solution");
const notes = await fetch(`${BASE}/api/notifications?address=${asker.publicKey()}`).then((x) => x.json());
ok(notes.notes.some((n: { href: string }) => n.href === `/forum/${id}`), "asker is notified of the reply");
console.log(`\nthread /forum/${id}`);
process.exit(fails ? 1 : 0);
