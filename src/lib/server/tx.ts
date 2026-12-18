/**
 * Transactions a person signs in their own wallet.
 *
 * The server builds and simulates the call with the person's address as the
 * source, so `require_auth` on that address is satisfied by their envelope
 * signature (Freighter or a Cavos control key). After they sign, the platform
 * wraps it in a fee-bump and pays the fee. Before paying it checks the inner
 * transaction is one of ours: a single call to the Lonca contract, or a USDC
 * trustline. Anything else is refused, so the fee account can't be drained by
 * arbitrary transactions.
 */
import { createHash } from "node:crypto";
import { PRIZE_CURRENCIES } from "../currencies";
import {
  Address, Asset, BASE_FEE, FeeBumpTransaction, Memo, MuxedAccount, Operation, StrKey, Transaction, TransactionBuilder, contract, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { NETWORK, RPC_URL, contractId, type LoncaClient } from "./lonca";
import { USDC, horizon, usdcBalance } from "./testnet";
import { isOnboarding, submitOnboarding } from "./account";
import { feeBumpAndSubmit } from "./platform";
import { memo } from "./memo";
import { store } from "./store";
import { quoteXlmForUsdc } from "./dex";
import { isPublicDomain } from "./sep1";
import { controlOf, isSetup, isShared, MultisigError, setupTx, submitSetup } from "./multisig";
import { loadEntry } from "./board";
import { isSmart, isWallet, relayKey, walletUsdc } from "./smart";

export type Action =
  | { kind: "submit"; id: number; link?: string; note?: string; agent?: boolean; team?: Share[] }
  | { kind: "dispute"; id: number }
  /** Take an entry back before the deadline; the bond comes back. */
  | { kind: "unenter"; id: number }
  /** Sponsor: move the deadline later by this many days, while nobody has entered. */
  | { kind: "extend"; id: number; days: number }
  /** `places` (0-based) lets winners skip places, e.g. a bug bounty with no critical finding. */
  | { kind: "award"; id: number; winners: string[]; places?: number[] }
  | { kind: "claim"; id: number; submitter: string }
  | { kind: "reject"; id: number; submitter: string }
  | { kind: "settle"; id: number }
  | { kind: "create"; bounty: NewBounty }
  | { kind: "trust" }
  | { kind: "swap"; usdc: number }
  | { kind: "domain"; domain: string }
  /** USDC out to any account, an exchange deposit address (with its memo) or a muxed M-address. */
  | { kind: "withdraw"; to: string; amount: number; memo?: string }
  /** Add co-signers: the network then needs `threshold` signatures for payments and contract calls. */
  | { kind: "cosigners"; cosigners: string[]; threshold: number };

export type BountyBrief = {
  sponsorName: string; sponsorUrl?: string; description: string; requirements: string[]; skills: string[];
  /** Bug bounties: the sponsor's X25519 key that reports are sealed to, base64. Committed on chain with the brief. */
  sealKey?: string;
  /** Entries only from accounts with a verified GitHub, the same bar Stellar Passport sets for builders. */
  buildersOnly?: boolean;
};
export type NewBounty = {
  title: string; category: "content" | "design" | "code" | "bug"; prizes: number[]; days: number; allowAgents: boolean; brief: BountyBrief;
  /** Prizes are in this currency; the contract converts them at Reflector's price. */
  currency?: (typeof FIAT)[number];
  /** Leave it off the board; the bounty page still works by link. */
  unlisted?: boolean;
};
/** Reflector testnet forex feeds a prize can be set in. */
export const FIAT = PRIZE_CURRENCIES;
export type Share = { to: string; bps: number };
const CATEGORIES = ["content", "design", "code", "bug"] as const;

/** What the chain commits to for a bounty's brief. */
export function briefHash(b: BountyBrief) {
  return createHash("sha256").update(JSON.stringify({
    sponsorName: b.sponsorName, sponsorUrl: b.sponsorUrl, description: b.description, requirements: b.requirements, skills: b.skills,
    sealKey: b.sealKey,
    buildersOnly: b.buildersOnly || undefined,
  })).digest();
}

/** Trim and bound a new bounty; throws a sentence when something is off. */
export function cleanBounty(n: NewBounty): NewBounty {
  const t = (s: unknown, max: number) => String(s ?? "").trim().slice(0, max);
  const out: NewBounty = {
    title: t(n.title, 90),
    category: n.category,
    prizes: (n.prizes ?? []).map(Number),
    days: Number(n.days),
    allowAgents: Boolean(n.allowAgents),
    currency: n.currency || undefined,
    unlisted: n.unlisted === true || undefined,
    brief: {
      sponsorName: t(n.brief?.sponsorName, 40),
      sponsorUrl: t(n.brief?.sponsorUrl, 200) || undefined,
      description: t(n.brief?.description, 2000),
      requirements: (n.brief?.requirements ?? []).map((r) => t(r, 200)).filter(Boolean).slice(0, 8),
      skills: (n.brief?.skills ?? []).map((r) => t(r, 24)).filter(Boolean).slice(0, 6),
      sealKey: n.brief?.sealKey ? t(n.brief.sealKey, 64) : undefined,
      buildersOnly: n.brief?.buildersOnly === true || undefined,
    },
  };
  if (out.title.length < 8) throw new TxError("Give the bounty a title of at least 8 characters.");
  if (!out.brief.sponsorName) throw new TxError("Say who is sponsoring it.");
  if (out.brief.description.length < 20) throw new TxError("Describe the task in a sentence or two.");
  if (!CATEGORIES.includes(out.category)) throw new TxError("Pick a category.");
  if (out.prizes.length < 1 || out.prizes.length > 3) throw new TxError("Between one and three prize places.");
  if (out.currency && !FIAT.includes(out.currency)) throw new TxError("That currency has no Reflector feed.");
  if (!out.currency && out.prizes.some((p) => !Number.isFinite(p) || p < 1 || p > 1000)) throw new TxError("Each place pays between 1 and 1,000 USDC.");
  if (out.currency && out.prizes.some((p) => !Number.isFinite(p) || p <= 0 || p > 10_000_000)) throw new TxError("Each place needs a positive amount.");
  // 10 minutes is for live demos on testnet; real bounties run for days.
  // 3 minutes only for unlisted judge-mode bounties.
  const minutes = Math.round(out.days * 1440);
  if (![10, 3 * 1440, 7 * 1440, 14 * 1440, 30 * 1440].includes(minutes) && !(minutes === 3 && out.unlisted)) throw new TxError("Pick how long entries stay open.");
  if (out.brief.sponsorUrl) checkUrl(out.brief.sponsorUrl);
  if (out.brief.sealKey && (out.category !== "bug" || Buffer.from(out.brief.sealKey, "base64").length !== 32)) throw new TxError("A sealing key is 32 bytes, for bug bounties only.");
  return out;
}

const METHODS = new Set(["submit", "award", "award_places", "claim", "reject", "settle", "create_bounty", "dispute", "withdraw", "extend"]);

/** A team split: up to five members, whole percent shares adding to 100. Empty means solo. */
function cleanTeam(team?: Share[]): Share[] {
  if (!team?.length) return [];
  if (team.length > 5) throw new TxError("A team has five members at most.");
  const out = team.map((m) => ({ to: String(m.to), bps: Math.round(Number(m.bps)) }));
  if (!out.every((m) => isActor(m.to) && m.bps > 0)) throw new TxError("Each member needs a Stellar address and a share.");
  if (out.reduce((a, m) => a + m.bps, 0) !== 10_000) throw new TxError("Team shares must add up to 100%.");
  if (new Set(out.map((m) => m.to)).size !== out.length) throw new TxError("Each member can appear once.");
  return out;
}

export class TxError extends Error {}

export const isAccount = (a: unknown): a is string => typeof a === "string" && StrKey.isValidEd25519PublicKey(a);

/** What a submission commits to on chain. The link and note stay off chain; anyone holding them can check the hash. */
export function entryHash(link = "", note = "") {
  return createHash("sha256").update(JSON.stringify({ link, note })).digest();
}

/** A classic account, or a Passkey Kit smart wallet (C…). */
export const isActor = (a: unknown): a is string => isAccount(a) || isSmart(a);

/** Same spec for every caller; only the source differs. */
async function clientFor(source: string): Promise<LoncaClient> {
  const base = await memo("spec", 3600, () =>
    contract.Client.from({ contractId: contractId(), networkPassphrase: NETWORK, rpcUrl: RPC_URL }),
  );
  return new contract.Client(base.spec, {
    contractId: contractId(), networkPassphrase: NETWORK, rpcUrl: RPC_URL, publicKey: source,
  }) as LoncaClient;
}

function checkUrl(link: string) {
  let u: URL;
  try { u = new URL(link); } catch { throw new TxError("The link isn't a valid URL."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new TxError("The link must start with https://");
  if (link.length > 500) throw new TxError("The link is too long.");
}

/** Build the unsigned transaction for `source` to sign. Simulation errors surface as contract error names. */
export async function build(source: string, a: Action): Promise<{ xdr: string }> {
  // A smart wallet signs only its authorization entries; Lonca's relay sources the call.
  const smart = isSmart(source);
  if (!smart && !isAccount(source)) throw new TxError("That isn't a Stellar account address.");
  if (smart && !(await isWallet(source))) throw new TxError("That isn't a Passkey Kit wallet on testnet.");
  if (smart && ["cosigners", "trust", "domain", "withdraw", "swap"].includes(a.kind)) throw new TxError("A passkey smart wallet can't do this yet. Use a classic Stellar account for it.");

  if (a.kind === "cosigners") {
    try {
      return { xdr: await setupTx(source, a.cosigners ?? [], Number(a.threshold)) };
    } catch (e) {
      throw new TxError(e instanceof MultisigError ? e.message : explain(e));
    }
  }
  // A shared account's transaction waits for co-signers, so give it an hour instead of minutes.
  const ttl = !smart && isShared(await controlOf(source)) ? 3600 : 300;

  if (a.kind === "trust") {
    const acct = await horizon().loadAccount(source);
    const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK })
      .addOperation(Operation.changeTrust({ asset: USDC }))
      .setTimeout(ttl)
      .build();
    return { xdr: tx.toXDR() };
  }

  if (a.kind === "domain") {
    // SEP-1: the account names its domain; the domain's stellar.toml names the account back.
    const domain = String(a.domain ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!isPublicDomain(domain) || domain.length > 32) throw new TxError("Enter a public domain name, like payper.live (32 characters at most).");
    const acct = await horizon().loadAccount(source);
    const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK })
      .addOperation(Operation.setOptions({ homeDomain: domain }))
      .setTimeout(ttl)
      .build();
    return { xdr: tx.toXDR() };
  }

  if (a.kind === "withdraw") {
    const to = String(a.to ?? "").trim();
    const amount = Number(a.amount);
    const memo = String(a.memo ?? "").trim();
    const muxed = StrKey.isValidMed25519PublicKey(to);
    if (!muxed && !isAccount(to)) throw new TxError("That isn't a Stellar address. It starts with G (or M for a sub-account).");
    if (to === source) throw new TxError("That's your own address.");
    if (!(amount > 0) || amount > 100_000 || Math.round(amount * 1e7) !== amount * 1e7) throw new TxError("Enter an amount in USDC.");
    if (muxed && memo) throw new TxError("An M-address already says which sub-account it is; leave the memo empty.");
    if (memo && !/^\d{1,19}$/.test(memo) && Buffer.byteLength(memo) > 28) throw new TxError("A memo is a number or at most 28 characters of text.");
    const base = muxed ? MuxedAccount.fromAddress(to, "0").baseAccount().accountId() : to;
    const dest = await horizon().loadAccount(base).catch(() => null);
    if (!dest) throw new TxError("That account doesn't exist on testnet yet.");
    const trusts = dest.balances.some((b) => "asset_code" in b && b.asset_code === USDC.code && b.asset_issuer === USDC.getIssuer());
    if (!trusts && base !== USDC.getIssuer()) throw new TxError("That account can't receive USDC: it has no USDC trustline.");
    const acct = await horizon().loadAccount(source);
    const have = Number(acct.balances.find((b) => "asset_code" in b && b.asset_code === USDC.code && b.asset_issuer === USDC.getIssuer())?.balance ?? 0);
    if (amount > have) throw new TxError(`You have ${have} USDC.`);
    const tx = new TransactionBuilder(acct, {
      fee: BASE_FEE, networkPassphrase: NETWORK,
      memo: memo ? (/^\d{1,19}$/.test(memo) && BigInt(memo) < 2n ** 64n ? Memo.id(memo) : Memo.text(memo)) : Memo.none(),
    })
      .addOperation(Operation.payment({ destination: to, asset: USDC, amount: amount.toFixed(7) }))
      .setTimeout(ttl)
      .build();
    return { xdr: tx.toXDR() };
  }

  if (a.kind === "swap") {
    // Path payment to self: spend XLM, receive the exact USDC the prize needs.
    const q = await quoteXlmForUsdc(Number(a.usdc)).catch((e) => { throw new TxError(e.message); });
    const acct = await horizon().loadAccount(source);
    const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK })
      .addOperation(Operation.pathPaymentStrictReceive({
        sendAsset: Asset.native(), sendMax: q.sendMax, destination: source, destAsset: USDC, destAmount: q.usdc.toFixed(7), path: q.path,
      }))
      .setTimeout(Math.min(ttl, 600))
      .build();
    return { xdr: tx.toXDR() };
  }

  const c = await clientFor(smart ? (await relayKey()).publicKey() : source);
  const id = "id" in a ? BigInt(a.id) : 0n;
  let assembled: contract.AssembledTransaction<unknown>;
  try {
    switch (a.kind) {
      case "submit": {
        // A link to the work, or the work itself as text (how agents usually deliver).
        if (!a.link && !a.note) throw new TxError("Add a link to your work, or the work itself.");
        if ((await store.bounty(contractId(), a.id))?.buildersOnly && !(await store.github(source))) {
          throw new TxError("This bounty takes entries from verified builders only. Verify your GitHub on your account page, then enter.");
        }
        if (a.link) checkUrl(a.link);
        if ((a.note ?? "").length > 8000) throw new TxError("The text is too long (8,000 characters at most).");
        assembled = await c.submit({ id, submitter: source, hash: entryHash(a.link, a.note), agent: Boolean(a.agent), team: cleanTeam(a.team) }, { timeoutInSeconds: ttl });
        break;
      }
      case "dispute":
        assembled = await c.dispute({ id, submitter: source }, { timeoutInSeconds: ttl });
        break;
      case "unenter":
        assembled = await c.withdraw({ id, submitter: source }, { timeoutInSeconds: ttl });
        break;
      case "extend": {
        if (![3, 7, 14].includes(a.days)) throw new TxError("Extend by 3, 7 or 14 days.");
        const b = await loadEntry(a.id).catch(() => null);
        if (!b) throw new TxError("No such bounty.");
        const deadline = BigInt(Math.max(b.deadline, Math.floor(Date.now() / 1000)) + a.days * 86_400);
        assembled = await c.extend({ id, deadline }, { timeoutInSeconds: ttl });
        break;
      }
      case "award":
        if (!a.winners.length || !a.winners.every(isActor)) throw new TxError("Pick at least one winner.");
        if (a.places) {
          if (a.places.length !== a.winners.length || !a.places.every((n) => Number.isInteger(n) && n >= 0 && n < 3)) throw new TxError("Each winner needs a place.");
          assembled = await c.award_places({ id, places: a.places, winners: a.winners }, { timeoutInSeconds: ttl });
        } else {
          assembled = await c.award({ id, winners: a.winners }, { timeoutInSeconds: ttl });
        }
        break;
      case "claim":
        if (!isActor(a.submitter)) throw new TxError("Unknown entry.");
        assembled = await c.claim({ id, submitter: a.submitter }, { timeoutInSeconds: ttl });
        break;
      case "reject":
        if (!isActor(a.submitter)) throw new TxError("Unknown entry.");
        assembled = await c.reject({ id, submitter: a.submitter }, { timeoutInSeconds: ttl });
        break;
      case "settle":
        assembled = await c.settle({ id }, { timeoutInSeconds: ttl });
        break;
      case "create": {
        const b = cleanBounty(a.bounty);
        // The lock is a USDC transfer; say so plainly rather than relay the token contract's error.
        const need = b.currency ? 0 : b.prizes.reduce((x, y) => x + y, 0);
        const have = need > 0 ? await (smart ? walletUsdc(source) : usdcBalance(source)) : 0;
        if (need > 0 && have < need) throw new TxError(`Locking this prize takes ${need} USDC, and the account has ${have.toFixed(2)}.`);
        assembled = await c.create_bounty({
          sponsor: source,
          kind: CATEGORIES.indexOf(b.category),
          title: b.title,
          brief: briefHash(b.brief),
          prizes: b.prizes.map((p) => BigInt(Math.round(p * 1e7))),
          deadline: BigInt(Math.floor(Date.now() / 1000) + Math.round(b.days * 86_400)),
          allow_agents: b.allowAgents,
          currency: b.currency,
        }, { timeoutInSeconds: ttl });
        break;
      }
    }
  } catch (e) {
    throw new TxError(explain(e));
  }
  if (assembled.simulation && "error" in assembled.simulation) throw new TxError(explain(assembled.simulation.error));
  return { xdr: assembled.built!.toXDR() };
}

const ERRORS: Record<number, string> = {
  1: "That bounty doesn't exist.",
  2: "The prize split isn't valid.",
  3: "The deadline isn't valid.",
  4: "This bounty is closed to new entries.",
  5: "You've already entered this bounty.",
  6: "This bounty has reached its entry limit.",
  7: "This bounty isn't open to AI agents.",
  8: "Sponsors can't enter their own bounty.",
  9: "That address hasn't entered this bounty.",
  10: "Too early: the deadline or the judging window hasn't passed yet.",
  11: "Each winner must be a different, valid entry.",
  12: "This bounty has already paid out.",
  13: "Reflector has no price for that currency right now.",
  14: "Reflector's price is too old to lock a prize at. Try again in a few minutes.",
  15: "Only a rejected entry can appeal.",
  16: "This entry has already appealed.",
  17: "An appeal is waiting for the arbiter, so winners can't be picked yet.",
  18: "There's no open appeal for this entry.",
  19: "Team shares must add up to 100%, with each member once.",
  20: "Winner badges can't be transferred.",
  21: "An entry marked as spam, or with an open appeal, can't be withdrawn.",
  22: "Someone has already entered, so the deadline can't move.",
  23: "This entry has already been paid.",
};

/** Turn a simulation failure into a sentence. Contract errors arrive as `Error(Contract, #n)`. */
export function explain(e: unknown): string {
  if (e instanceof TxError) return e.message;
  const s = String(e instanceof Error ? e.message : e);
  const m = s.match(/Error\(Contract, #(\d+)\)/);
  if (m && ERRORS[Number(m[1])]) return ERRORS[Number(m[1])];
  if (/trustline|TrustLine/i.test(s)) return "Your account needs a USDC trustline first.";
  if (/balance|insufficient|underfunded/i.test(s)) return "Not enough USDC: entering posts a 1 USDC bond.";
  if (/Account not found|does not exist/i.test(s)) return "This account isn't on the network yet.";
  return "The network refused this transaction.";
}

export type Sent = { hash: string; method: string; args: unknown[]; returned?: unknown };

/** What a signed transaction does, if it's one Lonca pays the fee for; throws otherwise. */
export function inspect(inner: Transaction): { method: string; args: unknown[] } {
  if (inner.operations.length !== 1) throw new TxError("One operation per transaction.");
  const op = inner.operations[0];

  let method = "trust";
  let args: unknown[] = [];
  if (op.type === "changeTrust") {
    const line = (op as Operation.ChangeTrust).line;
    if (!("code" in line) || line.code !== USDC.code || line.issuer !== USDC.issuer) throw new TxError("Only the USDC trustline is sponsored.");
  } else if (op.type === "setOptions") {
    // Only setting the home domain; no signer, threshold or flag changes ride on Lonca's fee.
    const o = op as Operation.SetOptions;
    const extra = [o.inflationDest, o.clearFlags, o.setFlags, o.masterWeight, o.lowThreshold, o.medThreshold, o.highThreshold, o.signer].some((v) => v !== undefined);
    if (extra || !o.homeDomain || !isPublicDomain(o.homeDomain)) throw new TxError("Only setting a home domain is sponsored.");
    method = "domain";
  } else if (op.type === "pathPaymentStrictReceive") {
    // XLM to USDC into the sender's own account, to fund a prize. Nothing else.
    const p = op as Operation.PathPaymentStrictReceive;
    const who = op.source ?? inner.source;
    if (p.destination !== who || !p.sendAsset.isNative() || !p.destAsset.equals(USDC) || Number(p.destAmount) > 1000) {
      throw new TxError("Only XLM to USDC into your own account is sponsored.");
    }
    method = "swap";
  } else if (op.type === "payment") {
    // A USDC withdrawal the sender signed. Lonca pays its fee so a 0 XLM account can still cash out.
    const p = op as Operation.Payment;
    if (!p.asset.equals(USDC) || Number(p.amount) > 100_000) throw new TxError("Only USDC withdrawals are sponsored.");
    method = "withdraw";
  } else if (op.type === "invokeHostFunction") {
    const fn = (op as Operation.InvokeHostFunction).func;
    if (fn.type !== "hostFunctionTypeInvokeContract") throw new TxError("Not a contract call.");
    const call = fn.invokeContract;
    if (Address.fromScAddress(call.contractAddress).toString() !== contractId()) throw new TxError("Only Lonca calls are sponsored.");
    method = call.functionName.toString();
    if (!METHODS.has(method)) throw new TxError("That call isn't sponsored.");
    args = call.args.map((v: xdr.ScVal) => scValToNative(v));
  } else {
    throw new TxError("That operation isn't sponsored.");
  }

  return { method, args };
}

/** Check the signed transaction is one we pay for, fee-bump it and submit. */
export async function send(signedXdr: string): Promise<Sent> {
  const tx = TransactionBuilder.fromXDR(signedXdr, NETWORK);
  if (tx instanceof FeeBumpTransaction) throw new TxError("Send the inner transaction, not a fee-bump.");
  const inner = tx as Transaction;
  if (isOnboarding(inner)) {
    try {
      return { hash: await submitOnboarding(inner), method: "onboard", args: [] };
    } catch (e) {
      throw new TxError(explain(e));
    }
  }
  if (isSetup(inner)) {
    try {
      return { hash: await submitSetup(inner), method: "multisig", args: [] };
    } catch (e) {
      throw new TxError(explain(e));
    }
  }
  const { method, args } = inspect(inner);
  try {
    const hash = await feeBumpAndSubmit(signedXdr);
    let returned: unknown;
    if (method === "create_bounty") {
      const r = await new rpc.Server(RPC_URL).getTransaction(hash);
      if (r.status === "SUCCESS" && r.returnValue) returned = scValToNative(r.returnValue);
    }
    return { hash, method, args, returned };
  } catch (e) {
    throw new TxError(explain(e));
  }
}
