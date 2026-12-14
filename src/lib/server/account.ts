/** Testnet account state and setup, shared by the browser API and the agent (MCP) endpoint. */
import { USDC, friendbot, horizon } from "./testnet";
import { dripUsdc } from "./platform";
import { store } from "./store";

export type AccountState = { exists: boolean; trusts: boolean; usdc: number };

export async function accountState(address: string): Promise<AccountState> {
  try {
    const acct = await horizon().loadAccount(address);
    const line = acct.balances.find((b) => "asset_code" in b && b.asset_code === USDC.code && b.asset_issuer === USDC.issuer);
    return { exists: true, trusts: Boolean(line), usdc: line ? Number(line.balance) : 0 };
  } catch {
    return { exists: false, trusts: false, usdc: 0 };
  }
}

/** Fund a new account from friendbot. Not for Cavos accounts, which create themselves. */
export async function createAccount(address: string) {
  if (!(await accountState(address)).exists) await friendbot(address);
  return accountState(address);
}

/** 30 test USDC, once per account, so anyone trying the app can post a small bounty. */
export async function sponsorDrip(address: string) {
  const now = await accountState(address);
  if (!now.trusts) throw new Error("Add the USDC trustline first.");
  if (now.usdc < 30 && (await store.claimDrip(address, "sponsor"))) await dripUsdc(address, "30");
  return accountState(address);
}

/** 5 test USDC, once per account, when it trusts USDC and holds less than 2. */
export async function drip(address: string) {
  const now = await accountState(address);
  if (!now.trusts) throw new Error("Add the USDC trustline first.");
  if (now.usdc < 2 && (await store.claimDrip(address))) await dripUsdc(address, "5");
  return accountState(address);
}
