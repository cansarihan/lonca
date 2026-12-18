/**
 * Passkey smart wallets (Passkey Kit). A wallet is a Soroban contract (a C… address)
 * whose signer is the person's passkey. It holds USDC as a token balance, needs no
 * trustline and no XLM, and authorizes Lonca calls with a passkey signature on the
 * call's authorization entry.
 *
 * Lonca is the wallet's relayer: the browser signs the authorization entries, sends
 * the call here, and Lonca's relay account (its own key, holding only XLM for fees)
 * sources, simulates and submits it. The relay never signs for anything but fees: a
 * call is relayed only when every authorization in it belongs to someone else's
 * address, so the relay's signature authorizes nothing.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import {
  Address, BASE_FEE, Contract, Keypair, Operation, StrKey, Transaction, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import { NETWORK, RPC_URL, USDC_SAC, contractId, fromUnits } from "./lonca";
import { platform, submitAndWait } from "./platform";
import { friendbot } from "./testnet";
import { memo } from "./memo";
import { store } from "./store";

/** Passkey Kit's canonical smart-wallet Wasm on testnet. Only wallets running it are served. */
export const WALLET_WASM = "97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e";
/** Lonca calls a smart wallet can make through the relay. */
const METHODS = new Set(["submit", "award", "award_places", "claim", "reject", "settle", "create_bounty", "dispute", "withdraw", "extend"]);

export class SmartError extends Error {}
export const isSmart = (a: unknown): a is string => typeof a === "string" && StrKey.isValidContract(a);

const server = () => new rpc.Server(RPC_URL);

/** True when `c` is deployed and runs Passkey Kit's wallet code. */
export function isWallet(c: string): Promise<boolean> {
  return memo(`wallet:${c}`, 3600, async () => {
    const wasm = await server().getContractWasmByContractId(c).catch(() => null);
    return Boolean(wasm && createHash("sha256").update(wasm).digest("hex") === WALLET_WASM);
  });
}

/** USDC a wallet holds, read from the token contract. */
export async function walletUsdc(c: string): Promise<number> {
  const relay = await relayKey();
  const s = server();
  const tx = new TransactionBuilder(await s.getAccount(relay.publicKey()), { fee: BASE_FEE, networkPassphrase: NETWORK })
    .addOperation(new Contract(USDC_SAC).call("balance", new Address(c).toScVal()))
    .setTimeout(30)
    .build();
  const sim = await s.simulateTransaction(tx);
  if (!rpc.Api.isSimulationSuccess(sim) || !sim.result) return 0;
  return fromUnits(scValToNative(sim.result.retval) as bigint);
}

export async function walletState(c: string) {
  const exists = await isWallet(c);
  return { exists, trusts: exists, usdc: exists ? await walletUsdc(c) : 0, xlm: 0, smart: true as const };
}

const FILE = "data/relay.key";
let kp: Promise<Keypair> | null = null;
/** The relay's own account: pays fees for smart-wallet calls, holds nothing else. */
export function relayKey(): Promise<Keypair> {
  return (kp ??= (async () => {
    if (existsSync(FILE)) return Keypair.fromSecret(readFileSync(FILE, "utf8").trim());
    const k = Keypair.random();
    await friendbot(k.publicKey());
    writeFileSync(FILE, k.secret(), { mode: 0o600 });
    return k;
  })());
}

// One relayed call at a time keeps the relay's sequence numbers in order.
let queue: Promise<unknown> = Promise.resolve();

/** What a relayed call is: a wallet deploy, or one Lonca call with its arguments. */
export type Relayed = { method: string; args: unknown[] };

/** Check a call the browser signed, then source, simulate and submit it from the relay. */
export function relay(signedXdr: string): Promise<Relayed & { hash: string; returned?: unknown }> {
  const run = queue.then(async () => {
    let tx: Transaction;
    try { tx = TransactionBuilder.fromXDR(signedXdr, NETWORK) as Transaction; } catch { throw new SmartError("The transaction couldn't be read."); }
    if (tx.operations.length !== 1 || tx.operations[0].type !== "invokeHostFunction") throw new SmartError("Send one contract call.");
    const op = tx.operations[0] as Operation.InvokeHostFunction;
    const relay = await relayKey();
    const what = check(op, [relay.publicKey(), platform().publicKey()]);

    const s = server();
    const built = new TransactionBuilder(await s.getAccount(relay.publicKey()), { fee: String(Number(BASE_FEE) * 10), networkPassphrase: NETWORK })
      .addOperation(Operation.invokeHostFunction({ func: op.func, auth: op.auth ?? [] }))
      .setTimeout(60)
      .build();
    // Simulating with the signed entries prices the passkey check; the entries are kept as signed.
    const sim = await s.simulateTransaction(built);
    if (!rpc.Api.isSimulationSuccess(sim)) throw new SmartError(rpc.Api.isSimulationError(sim) ? sim.error : "Simulation failed.");
    const ready = rpc.assembleTransaction(built, sim).build();
    ready.sign(relay);
    const hash = await submitAndWait(ready);
    let returned: unknown;
    if (what.method === "create_bounty") {
      const r = await s.getTransaction(hash);
      if (r.status === "SUCCESS" && r.returnValue) returned = scValToNative(r.returnValue);
    }
    return { ...what, hash, returned };
  });
  queue = run.catch(() => {});
  return run;
}

/**
 * A relayed call is either a deploy of Passkey Kit's wallet or one Lonca call. Every
 * authorization entry must be for an address other than Lonca's own keys, so nothing
 * rides on the relay's signature.
 */
function check(op: Operation.InvokeHostFunction, ours: string[]): Relayed {
  for (const e of op.auth ?? []) {
    const c = e.credentials;
    if (c.type === "sorobanCredentialsSourceAccount") throw new SmartError("A relayed call can't use the relay's own authorization.");
    const who = c.type === "sorobanCredentialsAddress" ? c.address.address : c.type === "sorobanCredentialsAddressV2" ? c.addressV2.address : null;
    if (!who || ours.includes(Address.fromScAddress(who).toString())) throw new SmartError("That authorization isn't allowed.");
  }
  const fn = op.func;
  if (fn.type === "hostFunctionTypeCreateContractV2") {
    const exe = fn.createContractV2.executable;
    if (exe.type !== "contractExecutableWasm" || exe.wasmHash.toString() !== WALLET_WASM) throw new SmartError("Only Passkey Kit wallets are deployed here.");
    return { method: "deploy", args: [] };
  }
  if (fn.type !== "hostFunctionTypeInvokeContract") throw new SmartError("Send one contract call.");
  const call = fn.invokeContract;
  if (Address.fromScAddress(call.contractAddress).toString() !== contractId()) throw new SmartError("Only Lonca calls are relayed.");
  const method = call.functionName.toString();
  if (!METHODS.has(method)) throw new SmartError("That call isn't relayed.");
  // The contract checks who may make each call; the relay only pays the fee.
  return { method, args: call.args.map((v: xdr.ScVal) => scValToNative(v)) };
}

/** Send test USDC from the platform's float to a wallet: a token transfer, since a contract has no trustline. */
export async function dripToWallet(c: string, amount: number): Promise<string> {
  const kp = platform();
  const s = server();
  const tx = new TransactionBuilder(await s.getAccount(kp.publicKey()), { fee: String(Number(BASE_FEE) * 10), networkPassphrase: NETWORK })
    .addOperation(new Contract(USDC_SAC).call("transfer", new Address(kp.publicKey()).toScVal(), new Address(c).toScVal(), nativeToScVal(BigInt(Math.round(amount * 1e7)), { type: "i128" })))
    .setTimeout(60)
    .build();
  const ready = await s.prepareTransaction(tx);
  ready.sign(kp);
  return submitAndWait(ready);
}

/** Test USDC once per wallet, like classic accounts get: 5 for an entry bond, 30 to fund a prize. */
export async function smartDrip(c: string, kind: "entry" | "sponsor") {
  const now = await walletState(c);
  if (!now.exists) throw new SmartError("This wallet isn't deployed yet.");
  const [below, amount] = kind === "entry" ? [2, 5] : [30, 30];
  if (now.usdc < below && (await store.claimDrip(c, kind))) {
    try { await dripToWallet(c, amount); } catch (e) { await store.releaseDrip(c, kind); throw e; }
  }
  return walletState(c);
}
