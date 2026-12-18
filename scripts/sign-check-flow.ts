/**
 * No blind signing, end to end: every transaction the API builds passes the browser's
 * check (src/lib/txCheck.ts), and transactions a dishonest server could send instead
 * are refused before signing. Needs `npm run dev` on :3100 (LONCA_NO_LIMITS=1).
 */
import { Asset, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
process.env.NEXT_PUBLIC_LONCA_CONTRACT_ID ??= process.env.LONCA_CONTRACT_ID;
const { checkTx, BlindSignRefused } = await import("../src/lib/txCheck");
type Expect = Parameters<typeof checkTx>[1];

const base = "http://localhost:3100";
const kp = Keypair.random();
const me = kp.publicKey();
const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json(); if (!r.ok) throw new Error(path + " " + JSON.stringify(j)); return j;
};
const sign = (x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(kp); return t.toXDR(); };
let failed = 0;
const ok = async (label: string, xdr: string, e: Expect) => {
  try { console.log(`pass   ${label}: ${await checkTx(xdr, e)}`); } catch (err) { failed++; console.log(`FAIL   ${label}: ${(err as Error).message}`); }
};
const refused = async (label: string, xdr: string, e: Expect) => {
  try { await checkTx(xdr, e); failed++; console.log(`FAIL   ${label}: was not refused`); } catch (err) {
    if (!(err instanceof BlindSignRefused)) { failed++; console.log(`FAIL   ${label}: ${err}`); } else console.log(`refuse ${label}: ${(err as Error).message}`);
  }
};

const o = await post("/api/account", { address: me, step: "onboard" });
await ok("onboard", o.xdr, { kind: "onboard", source: me });
await post("/api/tx/send", { xdr: sign(o.xdr) });
await post("/api/account", { address: me, step: "sponsor" });

const bounty = {
  title: "Sign check: explain auth entries in one page", category: "content", prizes: [3, 1], days: 10 / 1440, allowAgents: true, unlisted: true,
  brief: { sponsorName: "sign-check", description: "What a Soroban authorization entry is, and why a wallet should read it.", requirements: [], skills: [] },
};
const c = await post("/api/tx", { source: me, action: { kind: "create", bounty } });
const createExpect: Expect = { kind: "create", source: me, title: bounty.title, prizes: bounty.prizes, allowAgents: true };
await ok("create", c.xdr, createExpect);
await refused("create, but the person typed a 1 USDC prize", c.xdr, { ...createExpect, prizes: [1] } as Expect);
const made = await post("/api/tx/send", { xdr: sign(c.xdr), bounty });

// A second account enters it.
const entrant = Keypair.random();
const e = entrant.publicKey();
const eo = await post("/api/account", { address: e, step: "onboard" });
const signE = (x: string) => { const t = TransactionBuilder.fromXDR(x, Networks.TESTNET); t.sign(entrant); return t.toXDR(); };
await post("/api/tx/send", { xdr: signE(eo.xdr) });
await post("/api/account", { address: e, step: "drip" });
const entry = { link: "https://example.com/auth-entries", note: "" };
const s = await post("/api/tx", { source: e, action: { kind: "submit", id: made.id, ...entry } });
await ok("submit", s.xdr, { kind: "submit", source: e, id: made.id, ...entry });
await refused("submit, but the server swapped the link", s.xdr, { kind: "submit", source: e, id: made.id, link: "https://example.com/mine", note: "" });
await refused("submit, shown as a claim", s.xdr, { kind: "claim", source: e, id: made.id, submitter: e });
await refused("submit, for another account", s.xdr, { kind: "submit", source: me, id: made.id, ...entry });

// What a dishonest server could hand over instead: a plain USDC payment out of the account.
const acct = await (await fetch(`https://horizon-testnet.stellar.org/accounts/${e}`)).json();
const { Account } = await import("@stellar/stellar-sdk");
const drain = new TransactionBuilder(new Account(e, acct.sequence), { fee: "100", networkPassphrase: Networks.TESTNET })
  .addOperation(Operation.payment({ destination: me, asset: new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"), amount: "4" }))
  .setTimeout(300).build().toXDR();
await refused("a USDC payment passed off as an entry", drain, { kind: "submit", source: e, id: made.id, ...entry });
await refused("a submittable payment passed off as a profile proof", drain, { kind: "proof", source: e });

const p = await post("/api/profile", { address: e, profile: { name: "Sign check", bio: "", links: { x: "", github: "", site: "", passport: "" }, skills: [] } });
await ok("profile proof", p.xdr, { kind: "proof", source: e });

const st = await post("/api/tx", { source: me, action: { kind: "extend", id: made.id, days: 3 } }).catch(() => null);
if (st) await ok("extend", st.xdr, { kind: "extend", source: me, id: made.id });

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks behaved");
process.exit(failed ? 1 : 0);
