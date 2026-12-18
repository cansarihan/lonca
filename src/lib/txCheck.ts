/**
 * No blind signing. Lonca's server builds every transaction a wallet signs, so before
 * any wallet sees one the browser decodes it and checks it is the thing the person
 * asked for: the right account, the right Lonca call with the right arguments, and no
 * USDC leaving the account beyond what that call needs (the 1 USDC bond for an entry,
 * the prize for a new bounty). Anything else is refused before the wallet opens.
 *
 * It returns a one-line summary of what is about to be signed, shown to the person.
 */
import {
  Address, FeeBumpTransaction, Operation, StrKey, Transaction, TransactionBuilder, scValToNative, xdr,
} from "@stellar/stellar-sdk";

const NETWORK = "Test SDF Network ; September 2015";
const USDC_ISSUER = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
/** The USDC token contract (SAC) on testnet. */
export const USDC_SAC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const LONCA = process.env.NEXT_PUBLIC_LONCA_CONTRACT_ID ?? "";
const BOND = 1;

type Share = { to: string; bps: number };
/** What the person asked to sign. Mirrors the wallet's actions. */
export type Expect =
  | { kind: "submit"; source: string; id: number; link?: string; note?: string; agent?: boolean; team?: Share[] }
  | { kind: "dispute" | "unenter" | "settle"; source: string; id: number }
  | { kind: "extend"; source: string; id: number }
  | { kind: "award"; source: string; id: number; winners: string[]; places?: number[] }
  | { kind: "claim" | "reject"; source: string; id: number; submitter: string }
  | { kind: "create"; source: string; title: string; prizes: number[]; currency?: string; allowAgents: boolean }
  | { kind: "domain"; source: string; domain: string }
  | { kind: "withdraw"; source: string; to: string; amount: number; memo?: string }
  | { kind: "swap"; source: string; usdc: number }
  | { kind: "cosigners"; source: string; cosigners: string[]; threshold: number }
  | { kind: "onboard"; source: string }
  /** A never-submitted signature: a manageData proof or the sealing-key transaction. */
  | { kind: "proof"; source: string }
  /** A co-signer approving a shared account's pending transaction: any call Lonca would sponsor. */
  | { kind: "cosign"; source: string };

export class BlindSignRefused extends Error {
  name = "BlindSignRefused";
  constructor(why: string) { super(`Lonca refused to sign: ${why} Nothing was signed.`); }
}
const refuse = (why: string): never => { throw new BlindSignRefused(why); };

const fmt = (n: number) => (Math.round(n * 1e7) / 1e7).toString();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

async function entryHash(link = "", note = ""): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify({ link, note })));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The Lonca call in a transaction, and the USDC its authorization lets leave `source`. */
function loncaCall(tx: Transaction, source: string) {
  if (tx.operations.length !== 1) refuse("a contract call comes as one operation.");
  const op = tx.operations[0];
  if (op.type !== "invokeHostFunction") refuse("this was not a contract call.");
  const fn = (op as Operation.InvokeHostFunction).func;
  if (fn.type !== "hostFunctionTypeInvokeContract") return refuse("this was not a contract call.");
  const call = fn.invokeContract;
  const target = Address.fromScAddress(call.contractAddress).toString();
  if (!LONCA || target !== LONCA) refuse(`it calls ${target.slice(0, 6)}…, not the Lonca contract.`);
  const method = call.functionName.toString();
  const args = call.args.map((v: xdr.ScVal) => scValToNative(v));
  return { method, args, usdcOut: usdcAuthorized((op as Operation.InvokeHostFunction).auth ?? [], source, tx.source) };
}

/**
 * Walk the authorization trees the source signs for (its envelope signature covers
 * source-account credentials) and add up USDC transfers out of it. Any authorized
 * call outside Lonca and the USDC contract is refused.
 */
function usdcAuthorized(auth: xdr.SorobanAuthorizationEntry[], source: string, txSource: string): number {
  let out = 0;
  const visit = (inv: xdr.SorobanAuthorizedInvocation, parent?: string) => {
    const f = inv.function;
    let here: string | undefined;
    if (f.type === "sorobanAuthorizedFunctionTypeContractFn") {
      const c = f.contractFn;
      const target = Address.fromScAddress(c.contractAddress).toString();
      const name = c.functionName.toString();
      here = `${target === LONCA ? "lonca" : target === USDC_SAC ? "usdc" : "other"}.${name}`;
      if (target === USDC_SAC) {
        if (name !== "transfer") refuse(`it authorizes USDC "${name}".`);
        const [from, , amount] = c.args.map((v: xdr.ScVal) => scValToNative(v));
        if (from === source) out += Number(amount) / 1e7;
      } else if (target !== LONCA && !(name === "fund_escrow" && parent === "lonca.create_bounty")) {
        // The only outside call: a new bounty's own Trustless Work escrow, funded by create_bounty.
        refuse(`it authorizes a call to ${target.slice(0, 6)}…`);
      }
    } else {
      refuse("it authorizes deploying a contract.");
    }
    inv.subInvocations.forEach((sub) => visit(sub, here));
  };
  for (const e of auth) if (credentialOf(e.credentials, txSource) === source) visit(e.rootInvocation);
  return out;
}

/** Who an authorization entry is for; source-account credentials are the transaction source's. */
function credentialOf(c: xdr.SorobanCredentials, txSource: string): string | null {
  switch (c.type) {
    case "sorobanCredentialsSourceAccount": return txSource;
    case "sorobanCredentialsAddress": return Address.fromScAddress(c.address.address).toString();
    case "sorobanCredentialsAddressV2": return Address.fromScAddress(c.addressV2.address).toString();
    case "sorobanCredentialsAddressWithDelegates": return Address.fromScAddress(c.addressWithDelegates.addressCredentials.address).toString();
    default: return null;
  }
}

function decode(x: string): Transaction {
  let tx: Transaction | FeeBumpTransaction;
  try { tx = TransactionBuilder.fromXDR(x, NETWORK); } catch { return refuse("the transaction could not be read."); }
  if (tx instanceof FeeBumpTransaction) refuse("a wallet signs the inner transaction, not a fee-bump.");
  return tx as Transaction;
}

/** Check `x` is what `e` asked for; returns a one-line summary for the person. Throws `BlindSignRefused`. */
export async function checkTx(x: string, e: Expect): Promise<string> {
  const tx = decode(x);
  const ops = tx.operations;
  const ownOps = ops.filter((o) => (o.source ?? tx.source) === e.source);

  if (StrKey.isValidContract(e.source) && ["proof", "onboard", "cosigners", "cosign"].includes(e.kind)) refuse("a smart wallet signs Lonca calls only.");
  if (e.kind === "proof") {
    // Never valid on the network: sequence 1 or 0, or already expired. Safe to sign.
    const op = ops[0];
    if (tx.source !== e.source || ops.length !== 1 || op.type !== "manageData") refuse("a proof is one data entry on your own account.");
    if (BigInt(tx.sequence) > 1n && Number(tx.timeBounds?.maxTime ?? 0) > 1) refuse("this proof could be submitted to the network.");
    return `Signature only · ${(op as Operation.ManageData).name} · never sent to the network`;
  }

  if (e.kind === "onboard" || e.kind === "cosigners") {
    // Lonca's account is the source and pays the reserves; check what your account signs for.
    if (tx.source === e.source) refuse("this setup should be paid by Lonca, not your account.");
    if (!ownOps.length) refuse("nothing in it is for your account.");
    for (const o of ownOps) {
      if (o.type === "endSponsoringFutureReserves") continue;
      if (e.kind === "onboard" && o.type === "changeTrust") {
        const line = (o as Operation.ChangeTrust).line;
        if ("code" in line && line.code === "USDC" && line.issuer === USDC_ISSUER) continue;
      }
      if (e.kind === "cosigners" && o.type === "setOptions") {
        const s = o as Operation.SetOptions;
        const key = s.signer && "ed25519PublicKey" in s.signer ? s.signer.ed25519PublicKey : undefined;
        if (key && e.cosigners.includes(key) && s.signer!.weight === 1 && s.masterWeight === undefined) continue;
        if (!s.signer && s.masterWeight === 1 && s.medThreshold === e.threshold && s.highThreshold === e.threshold && s.lowThreshold === 1) continue;
      }
      refuse(`it has an unexpected "${o.type}" on your account.`);
    }
    return e.kind === "onboard"
      ? "Open your account and add USDC · reserves paid by Lonca"
      : `Add ${e.cosigners.length} co-signer${e.cosigners.length === 1 ? "" : "s"} · ${e.threshold} signatures needed`;
  }

  // A passkey smart wallet (C…) signs only its authorization entries; Lonca's relay is the source.
  const smart = StrKey.isValidContract(e.source);
  if (smart && ["domain", "withdraw", "swap"].includes(e.kind)) refuse("a smart wallet can't sign this kind of transaction here.");
  if (!smart && tx.source !== e.source) refuse("it is for a different account.");

  if (e.kind === "domain") {
    const o = ops[0] as Operation.SetOptions;
    const extra = [o.signer, o.masterWeight, o.lowThreshold, o.medThreshold, o.highThreshold, o.setFlags, o.clearFlags, o.inflationDest].some((v) => v !== undefined);
    if (ops.length !== 1 || o.type !== "setOptions" || extra || o.homeDomain !== e.domain) refuse("it changes more than your home domain.");
    return `Set your home domain to ${e.domain}`;
  }
  if (e.kind === "withdraw") {
    const p = ops[0] as Operation.Payment;
    const memo = tx.memo.value == null ? "" : String(tx.memo.value);
    if (ops.length !== 1 || p.type !== "payment" || p.destination !== e.to || !("code" in p.asset) || p.asset.code !== "USDC" || p.asset.issuer !== USDC_ISSUER
      || Number(p.amount) !== Number(fmt(e.amount)) || memo !== (e.memo ?? "")) refuse("the payment is not the one you entered.");
    return `Send ${fmt(e.amount)} USDC to ${e.to.slice(0, 4)}…${e.to.slice(-4)}${e.memo ? ` · memo ${e.memo}` : ""}`;
  }
  if (e.kind === "swap") {
    const p = ops[0] as Operation.PathPaymentStrictReceive;
    if (ops.length !== 1 || p.type !== "pathPaymentStrictReceive" || p.destination !== e.source || !p.sendAsset.isNative()
      || !("code" in p.destAsset) || p.destAsset.code !== "USDC" || p.destAsset.issuer !== USDC_ISSUER || Number(p.destAmount) !== Number(fmt(e.usdc))) refuse("the swap is not the one quoted.");
    return `Swap at most ${p.sendMax} XLM for ${fmt(e.usdc)} USDC on the Stellar DEX`;
  }

  const { method, args, usdcOut } = loncaCall(tx, e.source);
  const id = (n: unknown) => Number(n);
  const want = (m: string | string[], ok: boolean, why: string) => {
    if (!(Array.isArray(m) ? m : [m]).includes(method)) refuse(`it calls "${method}", not what you asked for.`);
    if (!ok) refuse(why);
  };
  const cap = (max: number) => { if (usdcOut > max + 1e-7) refuse(`it would move ${fmt(usdcOut)} USDC from your account.`); };

  switch (e.kind) {
    case "submit": {
      const [bid, who, hash, agent, team] = args as [bigint, string, Buffer, boolean, { to: string; bps: number }[]];
      const mine = await entryHash(e.link, e.note);
      const teamNow = (team ?? []).map((m) => ({ to: m.to, bps: Number(m.bps) }));
      const teamWant = (e.team ?? []).map((m) => ({ to: m.to, bps: Math.round(m.bps) }));
      want("submit", id(bid) === e.id && who === e.source && Buffer.from(hash).toString("hex") === mine && agent === Boolean(e.agent) && same(teamNow, teamWant),
        "the entry is not the one you wrote.");
      cap(BOND);
      return `Lonca · enter bounty #${e.id} · ${fmt(usdcOut)} USDC bond, returned unless marked spam`;
    }
    case "dispute":
    case "unenter":
      want(e.kind === "unenter" ? "withdraw" : "dispute", id(args[0]) === e.id && args[1] === e.source, "it is for another entry.");
      cap(0);
      return e.kind === "unenter" ? `Lonca · withdraw your entry from #${e.id} · bond comes back` : `Lonca · appeal the spam mark on #${e.id}`;
    case "settle":
      want("settle", id(args[0]) === e.id, "it is for another bounty.");
      cap(0);
      return `Lonca · settle bounty #${e.id} · moves none of your USDC`;
    case "extend":
      want("extend", id(args[0]) === e.id, "it is for another bounty.");
      cap(0);
      return `Lonca · move the deadline of #${e.id} to ${new Date(Number(args[1]) * 1000).toUTCString().slice(5, 22)} UTC`;
    case "award": {
      const ok = e.places
        ? method === "award_places" && id(args[0]) === e.id && same((args[1] as number[]).map(Number), e.places) && same(args[2], e.winners)
        : method === "award" && id(args[0]) === e.id && same(args[1], e.winners);
      want(["award", "award_places"], ok, "the winners are not the ones you picked.");
      cap(0);
      return `Lonca · pay ${e.winners.length} winner${e.winners.length === 1 ? "" : "s"} of #${e.id} from its escrow`;
    }
    case "claim":
    case "reject":
      want(e.kind, id(args[0]) === e.id && args[1] === e.submitter, "it is for another entry.");
      cap(0);
      return e.kind === "claim" ? `Lonca · pay out the entry of ${e.submitter.slice(0, 4)}… on #${e.id}` : `Lonca · mark ${e.submitter.slice(0, 4)}…'s entry on #${e.id} as spam`;
    case "create": {
      const [sponsor, , title, , prizes, , allow, currency] = args as [string, number, string, Buffer, bigint[], bigint, boolean, string | undefined];
      const units = (prizes ?? []).map((p) => Number(p) / 1e7);
      const fiat = e.currency ?? undefined;
      want("create_bounty", sponsor === e.source && title === e.title && allow === e.allowAgents && (currency ?? undefined) === fiat && same(units, e.prizes.map((p) => Number(fmt(p)))),
        "the bounty is not the one you filled in.");
      // A USDC prize moves exactly its total; one set in pesos or reais moves what Reflector says, shown here.
      if (!fiat) cap(e.prizes.reduce((a, b) => a + b, 0));
      return `Lonca · lock ${fmt(usdcOut)} USDC in a new escrow for "${e.title}"`;
    }
    case "cosign": {
      const allowed = ["submit", "award", "award_places", "claim", "reject", "settle", "create_bounty", "dispute", "withdraw", "extend"];
      if (!allowed.includes(method)) refuse(`"${method}" is not a Lonca action.`);
      return `Approve a shared-account call · Lonca · ${method}${usdcOut ? ` · ${fmt(usdcOut)} USDC` : ""}`;
    }
  }
}

/** A co-signer may approve a classic transaction too; describe it without a Lonca call. */
export async function checkCosign(x: string, source: string): Promise<string> {
  const tx = decode(x);
  if (tx.source !== source) refuse("it is for a different account.");
  const op = tx.operations[0];
  if (tx.operations.length === 1 && op?.type === "payment") {
    const p = op as Operation.Payment;
    if ("code" in p.asset && p.asset.code === "USDC" && p.asset.issuer === USDC_ISSUER) return `Approve sending ${p.amount} USDC to ${p.destination.slice(0, 4)}…${p.destination.slice(-4)}`;
  }
  return checkTx(x, { kind: "cosign", source });
}
