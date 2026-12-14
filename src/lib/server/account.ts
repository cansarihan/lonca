/** Testnet account state and setup, shared by the browser API and the agent (MCP) endpoint. */
import { BASE_FEE, Networks, Operation, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { USDC, horizon } from "./testnet";
import { dripUsdc, dripXlm, platform, submitAndWait } from "./platform";
import { store } from "./store";

export type AccountState = { exists: boolean; trusts: boolean; usdc: number; xlm: number };

export async function accountState(address: string): Promise<AccountState> {
  try {
    const acct = await horizon().loadAccount(address);
    const line = acct.balances.find((b) => "asset_code" in b && b.asset_code === USDC.code && b.asset_issuer === USDC.issuer);
    const native = acct.balances.find((b) => b.asset_type === "native");
    return { exists: true, trusts: Boolean(line), usdc: line ? Number(line.balance) : 0, xlm: native ? Number(native.balance) : 0 };
  } catch {
    return { exists: false, trusts: false, usdc: 0, xlm: 0 };
  }
}

/**
 * One transaction that opens the account (if needed) and its USDC trustline, with
 * Lonca sponsoring both reserves (CAP-33). The person never holds XLM: Lonca is the
 * source and pays the fee and the reserves. Returned signed by Lonca; the account
 * co-signs it. Null when there is nothing to do.
 */
export async function onboardingTx(address: string): Promise<string | null> {
  const now = await accountState(address);
  if (now.exists && now.trusts) return null;
  const kp = platform();
  const tx = new TransactionBuilder(await horizon().loadAccount(kp.publicKey()), { fee: String(Number(BASE_FEE) * 10), networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: address }));
  if (!now.exists) tx.addOperation(Operation.createAccount({ destination: address, startingBalance: "0" }));
  tx.addOperation(Operation.changeTrust({ asset: USDC, source: address }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: address }));
  const built = tx.setTimeout(300).build();
  built.sign(kp);
  return built.toXDR();
}

/** True when `tx` is exactly an onboarding transaction Lonca built, so it can be submitted as is. */
export function isOnboarding(tx: Transaction): boolean {
  const me = platform().publicKey();
  const ops = tx.operations;
  if (tx.source !== me || ops.length < 3 || ops.length > 4) return false;
  const begin = ops[0], end = ops[ops.length - 1], trust = ops[ops.length - 2];
  if (begin.type !== "beginSponsoringFutureReserves" || (begin.source && begin.source !== me)) return false;
  const who = begin.sponsoredId;
  if (ops.length === 4) {
    const c = ops[1];
    if (c.type !== "createAccount" || c.destination !== who || Number(c.startingBalance) !== 0 || (c.source && c.source !== me)) return false;
  }
  if (trust.type !== "changeTrust" || trust.source !== who) return false;
  const line = trust.line;
  if (!("code" in line) || line.code !== USDC.code || line.issuer !== USDC.issuer) return false;
  return end.type === "endSponsoringFutureReserves" && end.source === who;
}

export async function submitOnboarding(tx: Transaction): Promise<string> {
  return submitAndWait(tx);
}

/** 200 test XLM, once per account, so a test account can try funding a prize in XLM through the DEX. */
export async function xlmDrip(address: string) {
  const now = await accountState(address);
  if (!now.exists) throw new Error("Open the account first.");
  if (now.xlm < 50 && (await store.claimDrip(address, "xlm"))) await dripXlm(address, "200");
  return accountState(address);
}

/** 30 test USDC, once per account, so anyone trying the app can post a small bounty. */
export async function sponsorDrip(address: string) {
  const now = await accountState(address);
  if (!now.trusts) throw new Error("Add the USDC trustline first.");
  if (now.usdc < 30 && (await store.claimDrip(address, "sponsor"))) await paidOrReleased(address, "30", "sponsor");
  return accountState(address);
}

async function paidOrReleased(address: string, amount: string, kind: "entry" | "sponsor") {
  try {
    await dripUsdc(address, amount);
  } catch (e) {
    await store.releaseDrip(address, kind);
    throw e;
  }
}

/** 5 test USDC, once per account, when it trusts USDC and holds less than 2. */
export async function drip(address: string) {
  const now = await accountState(address);
  if (!now.trusts) throw new Error("Add the USDC trustline first.");
  if (now.usdc < 2 && (await store.claimDrip(address))) await paidOrReleased(address, "5", "entry");
  return accountState(address);
}
