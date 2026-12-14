/**
 * Stellar Wallets Kit: xBull, Lobstr, Albedo, Hana, Rabet and others behind one modal.
 * Loaded on demand so the kit's modules don't weigh on pages that never open it.
 */
const KEY = "lonca:swk";

async function kit() {
  const [{ StellarWalletsKit }, { defaultModules }, { Networks }] = await Promise.all([
    import("@creit.tech/stellar-wallets-kit/sdk"),
    import("@creit.tech/stellar-wallets-kit/modules/utils"),
    import("@creit.tech/stellar-wallets-kit/types"),
  ]);
  const g = globalThis as { __swk?: boolean };
  if (!g.__swk) {
    StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET, selectedWalletId: saved()?.wallet });
    g.__swk = true;
  }
  return StellarWalletsKit;
}

export function saved(): { wallet: string; address: string; name?: string } | null {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "null"); } catch { return null; }
}

export async function connectKit(): Promise<{ wallet: string; address: string }> {
  const k = await kit();
  const { address } = await k.authModal();
  const s = { wallet: k.selectedModule.productId, name: k.selectedModule.productName, address };
  localStorage.setItem(KEY, JSON.stringify(s));
  return s;
}

export async function signWithKit(xdr: string, address: string, networkPassphrase: string): Promise<string> {
  const k = await kit();
  const s = saved();
  if (s) k.setWallet(s.wallet);
  const { signedTxXdr } = await k.signTransaction(xdr, { networkPassphrase, address });
  return signedTxXdr;
}

export async function disconnectKit() {
  localStorage.removeItem(KEY);
  try { await (await kit()).disconnect(); } catch {}
}

export function kitWalletName(): string | null {
  return saved()?.name ?? null;
}
