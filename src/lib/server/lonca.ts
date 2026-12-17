/** Typed access to the Lonca contract on testnet. */
import { Asset, contract, Keypair, Networks } from "@stellar/stellar-sdk";

export const NETWORK = Networks.TESTNET;
export const RPC_URL = process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org";
export const USDC_SAC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5").contractId(NETWORK);

/** Trustless Work multi-release escrow Wasm on testnet, and the address its protocol fee goes to. */
export const TW_ESCROW_WASM = "5618791548edfc44074e4b79e5d1b29f5712ff98eead12d22fb4d7f04d4edbf2";
export const TW_FEE_ADDRESS = "GA6KH5VWPCHBOEF63X57SPX6T4H366YFFKKGCVDBTXT2N7JVL6PJCK7G";

export const USDC_UNIT = 10_000_000n;
export const usdc = (n: number) => BigInt(Math.round(n * 1e7));
export const fromUnits = (v: bigint | number) => Number(v) / 1e7;

export enum Kind { Content = 0, Design = 1, Code = 2, Bug = 3 }
export enum Status { Open = 0, Awarded = 1, Settled = 2 }

export type Bounty = {
  sponsor: string;
  escrow: string;
  kind: Kind;
  title: string;
  brief: Buffer;
  prizes: bigint[];
  deadline: bigint;
  judge_end: bigint;
  allow_agents: boolean;
  status: Status;
  submitters: string[];
  /** True when the prize was set in a local currency; read the quote with `quote(id)`. */
  fiat: boolean;
  disputes: number;
  escrow_disputed: boolean;
  held: bigint;
  /** After `settle`: each valid entry's equal share. */
  share: bigint;
};
export type FiatQuote = { currency: string; local: bigint[]; price: bigint; decimals: number; at: bigint };
export type Share = { to: string; bps: number };
export type Submission = {
  hash: Buffer; at: bigint; ledger: number; agent: boolean; rejected: boolean;
  disputed: boolean; appealed: boolean; team: Share[];
  /** Paid out by `claim`. `rank` (1-based, 0 for none) and `prize` are set by `award`. */
  claimed: boolean; rank: number; prize: bigint;
};
export type Win = { bounty: bigint; rank: number; amount: bigint };

export function contractId(): string {
  const id = process.env.LONCA_CONTRACT_ID;
  if (!id) throw new Error("LONCA_CONTRACT_ID is not set — run `npm run deploy`");
  return id;
}

// The generated client's methods come from the on-chain spec, so they are untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LoncaClient = contract.Client & Record<string, (args?: any, opts?: any) => Promise<contract.AssembledTransaction<any>>>;

/** A client that signs as `kp`, or a read-only one when no keypair is given. */
export async function lonca(kp?: Keypair, id = contractId()): Promise<LoncaClient> {
  const signer = kp ? { publicKey: kp.publicKey(), ...contract.basicNodeSigner(kp, NETWORK) } : {};
  return (await contract.Client.from({ contractId: id, networkPassphrase: NETWORK, rpcUrl: RPC_URL, ...signer })) as LoncaClient;
}

/** Simulate a read-only call and return its decoded result. */
/**
 * Contract reads are simulations, and the public testnet RPC refuses them ("preflight queue full")
 * when a cold page fires dozens at once. Keep a few in flight and retry that refusal with backoff.
 */
const MAX_READS = 6;
let inFlight = 0;
const waiting: (() => void)[] = [];
export async function throttled<T>(f: () => Promise<T>): Promise<T> {
  if (inFlight >= MAX_READS) await new Promise<void>((r) => waiting.push(r));
  inFlight++;
  try {
    for (let attempt = 0; ; attempt++) {
      try { return await f(); } catch (e) {
        const busy = /queue full|retry later|-32004/.test(String((e as { message?: string })?.message ?? e));
        if (!busy || attempt >= 4) throw e;
        await new Promise((r) => setTimeout(r, 400 * 2 ** attempt));
      }
    }
  } finally {
    inFlight--;
    waiting.shift()?.();
  }
}

export async function read<T>(method: string, args?: Record<string, unknown>): Promise<T> {
  const c = await lonca();
  return throttled(async () => (await c[method](args)).result as T);
}

/** Build, simulate, sign and submit a call as `kp`; returns the decoded result and the hash. */
export async function call<T>(kp: Keypair, method: string, args: Record<string, unknown>) {
  const c = await lonca(kp);
  const tx = await c[method](args);
  const sent = await tx.signAndSend();
  return { result: sent.result as T, hash: sent.sendTransactionResponse?.hash ?? "" };
}

/** Pay every unpaid entry of a closed bounty, as Lonca's keeper does (anyone may call `claim`). */
export async function claimEntries(kp: Keypair, id: bigint | number) {
  const b = await read<Bounty>("bounty", { id: BigInt(id) });
  for (const who of b.submitters) {
    const s = await read<Submission | undefined>("submission", { id: BigInt(id), submitter: who });
    if (s && !s.claimed) await call(kp, "claim", { id: BigInt(id), submitter: who });
  }
}
