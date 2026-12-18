/**
 * Passkey smart wallets through Passkey Kit. The wallet is a Soroban contract whose
 * signer is a passkey (Face ID, Touch ID, Windows Hello); there is no seed phrase and
 * no key to lose in the browser. Lonca's server relays the calls and pays the fees.
 *
 * Passkey Kit runs on Stellar SDK 16 and the app on 17, so transactions cross between
 * them as base64 XDR. The kit is loaded only when someone uses a smart wallet.
 */
import { Address, Operation, TransactionBuilder, xdr as xdr17, type Transaction } from "@stellar/stellar-sdk";

const NETWORK = "Test SDF Network ; September 2015";
const RPC = "https://soroban-testnet.stellar.org";
/** Passkey Kit's canonical smart-wallet Wasm (the server checks the same hash). */
const WALLET_WASM = "97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e";

type Kit = import("passkey-kit").PasskeyKit;
let kitP: Promise<Kit> | null = null;
function kit(): Promise<Kit> {
  return (kitP ??= (async () => {
    const [{ PasskeyKit }, { LocalStorageAdapter }] = await Promise.all([import("passkey-kit"), import("passkey-kit/storage")]);
    return new PasskeyKit({
      rpcUrl: RPC, networkPassphrase: NETWORK, walletWasmHash: WALLET_WASM,
      storage: new LocalStorageAdapter("lonca:passkey-kit"), timeoutInSeconds: 60,
    });
  })());
}

export type Smart = { keyId: string; contractId: string };

/**
 * Make a passkey and deploy its wallet. `relay` sends the signed deploy and returns
 * its hash; the kit then checks the deploy on chain before connecting.
 */
export async function createSmartWallet(relay: (xdr: string) => Promise<string>): Promise<Smart> {
  const k = await kit();
  const created = await k.createWallet("Lonca", `lonca-${new Date().toISOString().slice(0, 10)}`);
  const hash = await relay(created.signedTx);
  await k.confirmWalletCreation(created, hash);
  const c = await k.connectWallet({ keyId: created.keyIdBase64 });
  return { keyId: c.keyIdBase64, contractId: c.contractId };
}

/** Connect a wallet this browser made before (one passkey prompt). */
export async function connectSmartWallet(keyId?: string): Promise<Smart> {
  const k = await kit();
  const c = await k.connectWallet(keyId ? { keyId } : {});
  return { keyId: c.keyIdBase64, contractId: c.contractId };
}

/**
 * Sign the wallet's authorization entries in a call the server built, with the
 * passkey. Returns the same call with the signed entries; the server relays it.
 */
export async function signWithSmartWallet(txXdr: string, w: Smart): Promise<string> {
  const k = await kit();
  if (k.contractId !== w.contractId) await k.connectWallet({ keyId: w.keyId });
  // The kit's own SDK 16 copy (aliased in next.config.mjs), so the entry is one of its objects.
  const { xdr: xdr16 } = await import("stellar-sdk-v16");
  return signAuthEntries(txXdr, w.contractId, async (entry) =>
    (await k.signAuthEntry(xdr16.SorobanAuthorizationEntry.fromXDR(entry, "base64"))).toXDR("base64"));
}

/**
 * Replace the wallet's authorization entries in a one-call transaction with signed
 * ones. `signEntry` takes and returns base64 XDR, so the signer can live on another
 * SDK version. Other entries are left as they are.
 */
export async function signAuthEntries(txXdr: string, contractId: string, signEntry: (entry: string) => Promise<string>): Promise<string> {
  const tx = TransactionBuilder.fromXDR(txXdr, NETWORK) as Transaction;
  const op = tx.operations[0] as Operation.InvokeHostFunction;
  if (tx.operations.length !== 1 || op.type !== "invokeHostFunction") throw new Error("A smart wallet signs one contract call.");
  const signed: xdr17.SorobanAuthorizationEntry[] = [];
  for (const entry of op.auth ?? []) {
    const c = entry.credentials;
    // Protocol 27 simulations return address-bound V2 credentials; Passkey Kit signs both.
    const who = c.type === "sorobanCredentialsAddress" ? c.address.address : c.type === "sorobanCredentialsAddressV2" ? c.addressV2.address : null;
    const mine = who !== null && Address.fromScAddress(who).toString() === contractId;
    signed.push(mine ? xdr17.SorobanAuthorizationEntry.fromXDR(await signEntry(entry.toXDR("base64")), "base64") : entry);
  }
  return TransactionBuilder.cloneFrom(tx).clearOperations()
    .addOperation(Operation.invokeHostFunction({ func: op.func, auth: signed }))
    .build()
    .toXDR();
}
