/** Testnet plumbing: fund an account, open a USDC trustline, buy USDC on the DEX. */
import { Asset, BASE_FEE, Horizon, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";

export const USDC = new Asset("USDC", "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5");
export const horizon = () => new Horizon.Server(process.env.STELLAR_HORIZON_URL ?? "https://horizon-testnet.stellar.org");

export async function friendbot(pub: string) {
  const r = await fetch(`https://friendbot.stellar.org?addr=${pub}`);
  if (!r.ok && !/createAccountAlreadyExist|already funded/.test(await r.text())) throw new Error(`friendbot ${r.status}`);
}

/** Trustline + buy exactly `usdc` USDC with XLM, in one transaction. */
export async function trustAndBuyUsdc(kp: Keypair, usdc: string) {
  const h = horizon();
  const acct = await h.loadAccount(kp.publicKey());
  const hasLine = acct.balances.some((b) => "asset_code" in b && b.asset_code === "USDC" && b.asset_issuer === USDC.getIssuer());
  const tb = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET });
  if (!hasLine) tb.addOperation(Operation.changeTrust({ asset: USDC }));
  tb.addOperation(Operation.pathPaymentStrictReceive({
    sendAsset: Asset.native(), sendMax: "2000", destination: kp.publicKey(), destAsset: USDC, destAmount: usdc, path: [],
  }));
  const tx = tb.setTimeout(60).build();
  tx.sign(kp);
  return h.submitTransaction(tx);
}

export async function usdcBalance(pub: string) {
  const acct = await horizon().loadAccount(pub);
  const b = acct.balances.find((x) => "asset_code" in x && x.asset_code === "USDC" && x.asset_issuer === USDC.getIssuer());
  return b ? Number(b.balance) : 0;
}

export function signXdr(xdr: string, kp: Keypair) {
  const tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET);
  tx.sign(kp);
  return tx.toXDR();
}
