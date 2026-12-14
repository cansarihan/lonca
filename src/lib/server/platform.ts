/**
 * The platform account: deploys the contract, pays fees for accounts that start at
 * 0 XLM (Cavos), and drips test USDC. It holds no role on any bounty escrow, so it
 * cannot move a prize.
 */
import { Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, rpc, FeeBumpTransaction, Transaction } from "@stellar/stellar-sdk";
import { USDC, horizon } from "./testnet";

export function platform(): Keypair {
  const s = process.env.PLATFORM_SECRET;
  if (!s) throw new Error("PLATFORM_SECRET is not set — run `npm run setup`");
  return Keypair.fromSecret(s);
}

export const soroban = () => new rpc.Server(process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org");

/** Submit and wait for the ledger. Returns the hash, or throws with the result code. */
export async function submitAndWait(tx: Transaction | FeeBumpTransaction): Promise<string> {
  const server = soroban();
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
    throw new Error(`submit ${sent.status}: ${sent.errorResult?.toXDR("base64") ?? "unknown"}`);
  }
  for (let i = 0; i < 40; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") return sent.hash;
    if (r.status === "FAILED") throw new Error(`transaction ${sent.hash} failed`);
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  throw new Error(`transaction ${sent.hash} not confirmed in 40s`);
}

/** Wrap a member-signed transaction so the platform pays its fee (CAP-15). */
export async function feeBumpAndSubmit(signedInnerXdr: string): Promise<string> {
  const inner = TransactionBuilder.fromXDR(signedInnerXdr, Networks.TESTNET);
  if (inner instanceof FeeBumpTransaction) throw new Error("already a fee-bump");
  const fee = String(Math.max(Number(inner.fee) * 2, Number(BASE_FEE) * 10));
  const bump = TransactionBuilder.buildFeeBumpTransaction(platform(), fee, inner, Networks.TESTNET);
  bump.sign(platform());
  return submitAndWait(bump);
}

export async function platformSign(xdr: string): Promise<string> {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET) as Transaction;
  tx.sign(platform());
  return tx.toXDR();
}

/** Test USDC from the platform's float. The receiver must already trust USDC. */
export async function dripXlm(to: string, amount: string) {
  const kp = platform();
  const acct = await horizon().loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: to, asset: Asset.native(), amount }))
    .setTimeout(60)
    .build();
  tx.sign(kp);
  return (await horizon().submitTransaction(tx)).hash;
}

export async function dripUsdc(to: string, amount: string) {
  const kp = platform();
  const acct = await horizon().loadAccount(kp.publicKey());
  const tx = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: to, asset: USDC, amount }))
    .setTimeout(60)
    .build();
  tx.sign(kp);
  return (await horizon().submitTransaction(tx)).hash;
}

export { Asset };
