"use client";
/**
 * One wallet surface for the app. People sign in with email or Google through
 * Cavos (a self-custodial Stellar account, no seed phrase), connect Freighter, or
 * try it instantly with a testnet key kept in this browser.
 * Either way the server builds the transaction, the wallet signs it, and the
 * platform pays the network fee.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { CavosProvider, useCavos } from "@cavos/kit/react";
import { requestAccess, signTransaction } from "@stellar/freighter-api";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";

const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };
const FREIGHTER_KEY = "lonca:freighter";
const BURNER_KEY = "lonca:testnet-key";

export type Action =
  | { kind: "submit"; id: number; link?: string; note?: string; agent?: boolean; team?: { to: string; bps: number }[] }
  | { kind: "award"; id: number; winners: string[] }
  | { kind: "reject"; id: number; submitter: string }
  | { kind: "settle"; id: number }
  | { kind: "domain"; domain: string }
  | { kind: "dispute"; id: number };

export type NewBounty = {
  title: string; category: "content" | "design" | "code" | "bug"; prizes: number[]; days: number; allowAgents: boolean;
  brief: { sponsorName: string; sponsorUrl?: string; description: string; requirements: string[]; skills: string[] };
  /** Prizes are in this currency; the contract converts them at Reflector's price. */
  currency?: "ARS" | "BRL" | "MXN" | "EUR" | "GBP" | "CAD" | "CHF" | "THB";
};

type Account = { exists: boolean; trusts: boolean; usdc: number; xlm: number };

type Wallet = {
  address: string | null;
  via: "cavos" | "freighter" | "burner" | null;
  account: Account | null;
  signInOpen: boolean;
  openSignIn: () => void;
  closeSignIn: () => void;
  connectFreighter: () => Promise<void>;
  signInWithCavos: () => void;
  /** A fresh testnet key kept in this browser, for trying Lonca without any account. */
  startTestnetKey: () => void;
  signOut: () => void;
  /** Make sure the account exists, trusts USDC and has test USDC: for a bond, or `sponsor` USDC to fund a prize. */
  prepare: (step?: (s: string) => void, sponsor?: number, payWith?: "usdc" | "xlm") => Promise<void>;
  /** Build, sign and send a Lonca call. Returns the transaction hash. */
  run: (action: Action) => Promise<string>;
  /** Lock the prize and publish a bounty. Returns its id. */
  post: (bounty: NewBounty) => Promise<{ hash: string; id: number }>;
  refresh: () => Promise<void>;
};

const Ctx = createContext<Wallet | null>(null);

export function useWallet() {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWallet outside <WalletProvider>");
  return w;
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Something went wrong. Try again.");
  return j as T;
}

export function WalletProvider({ children }: { children: ReactNode }) {
  return (
    <CavosProvider
      config={{
        appId: process.env.NEXT_PUBLIC_CAVOS_APP_ID,
        environment: (process.env.NEXT_PUBLIC_CAVOS_ENVIRONMENT as "development" | "production") ?? "development",
        chains: ["stellar"],
        defaultChain: "stellar",
        network: "testnet",
        appSalt: "lonca",
      }}
      modal={{ appName: "Lonca", providers: ["google", "email"], primaryColor: "#121110", theme: "light", radius: 14 }}
    >
      <Inner>{children}</Inner>
    </CavosProvider>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const cavos = useCavos();
  const [freighter, setFreighter] = useState<string | null>(null);
  const [burner, setBurner] = useState<Keypair | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);

  useEffect(() => {
    setFreighter(localStorage.getItem(FREIGHTER_KEY));
    const s = localStorage.getItem(BURNER_KEY);
    if (s) { try { setBurner(Keypair.fromSecret(s)); } catch { localStorage.removeItem(BURNER_KEY); } }
  }, []);

  const cavosAddress = cavos.isAuthenticated && cavos.wallet?.chain === "stellar" ? cavos.address : null;
  const address = cavosAddress ?? freighter ?? burner?.publicKey() ?? null;
  const via = cavosAddress ? "cavos" : freighter ? "freighter" : burner ? "burner" : null;

  const refresh = useCallback(async () => {
    if (!address) return setAccount(null);
    setAccount(await api<Account>(`/api/account?address=${address}`).catch(() => null));
  }, [address]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (cavosAddress) setSignInOpen(false); }, [cavosAddress]);

  const stellar = () => {
    const w = cavos.wallet;
    if (!w || w.chain !== "stellar") throw new Error("Sign in first.");
    return w;
  };

  const sign = useCallback(async (xdr: string) => {
    if (via === "cavos") {
      if (cavos.walletStatus.needsDeviceApproval) await cavos.authorizeDevice();
      return stellar().signXdr(xdr);
    }
    if (via === "freighter") {
      const r = await signTransaction(xdr, { networkPassphrase: NETWORK_PASSPHRASE, address: freighter! });
      if (r.error) throw new Error(r.error.message ?? "Freighter didn't sign.");
      return r.signedTxXdr;
    }
    if (via === "burner" && burner) {
      const tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
      tx.sign(burner);
      return tx.toXDR();
    }
    throw new Error("Sign in first.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [via, freighter, burner, cavos]);

  const prepare = useCallback(async (step: (s: string) => void = () => {}, sponsor?: number, payWith: "usdc" | "xlm" = "usdc") => {
    if (!address) throw new Error("Sign in first.");
    let a = await api<Account>(`/api/account?address=${address}`);
    if (via === "cavos") {
      if (!a.exists) { step("Creating your Stellar account"); await stellar().create(); }
      if (!(await api<Account>(`/api/account?address=${address}`)).trusts) { step("Adding USDC to your account"); await stellar().addTrustline(USDC); }
    } else if (!a.exists || !a.trusts) {
      // One transaction: Lonca opens the account and the USDC trustline and sponsors
      // their reserves, so this account never needs XLM.
      step(a.exists ? "Adding USDC to your account" : "Opening your Stellar account");
      const { xdr } = await api<{ xdr: string | null }>("/api/account", { address, step: "onboard" });
      if (xdr) await api("/api/tx/send", { xdr: await sign(xdr) });
    }
    a = await api<Account>(`/api/account?address=${address}`);
    if (sponsor !== undefined && payWith === "xlm" && a.usdc < sponsor) {
      // Fund the prize in XLM: the Stellar DEX converts exactly the USDC still missing.
      const missing = Math.ceil((sponsor - a.usdc) * 1e7) / 1e7;
      const q = await api<{ xlm: number; sendMax: number }>(`/api/quote?usdc=${missing}`);
      if (a.xlm < q.sendMax + 2 && via !== "cavos") { step("Sending you test XLM"); a = await api<Account>("/api/account", { address, step: "xlm" }); }
      if (a.xlm < q.sendMax + 2) throw new Error(`Converting needs about ${q.xlm.toFixed(2)} XLM and this account holds ${a.xlm.toFixed(2)}.`);
      step(`Converting ${q.xlm.toFixed(2)} XLM to ${missing} USDC on the Stellar DEX`);
      const { xdr } = await api<{ xdr: string }>("/api/tx", { source: address, action: { kind: "swap", usdc: missing } });
      await api("/api/tx/send", { xdr: await sign(xdr) });
      a = await api<Account>(`/api/account?address=${address}`);
    } else if (sponsor !== undefined && a.usdc < sponsor) {
      step("Sending you test USDC for the prize");
      a = await api<Account>("/api/account", { address, step: "sponsor" });
      if (a.usdc < sponsor) throw new Error(`The prize is ${sponsor} USDC and this account holds ${a.usdc}. Test accounts get 30 USDC once.`);
    } else if (sponsor === undefined && a.usdc < 1) {
      step("Sending you test USDC");
      a = await api<Account>("/api/account", { address, step: "drip" });
    }
    setAccount(a);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, via, sign]);

  const run = useCallback(async (action: Action) => {
    if (!address) throw new Error("Sign in first.");
    const { xdr } = await api<{ xdr: string }>("/api/tx", { source: address, action });
    const signed = await sign(xdr);
    const entry = action.kind === "submit" ? { link: action.link, note: action.note } : undefined;
    const { hash } = await api<{ hash: string }>("/api/tx/send", { xdr: signed, entry });
    void refresh();
    return hash;
  }, [address, sign, refresh]);

  const post = useCallback(async (bounty: NewBounty) => {
    if (!address) throw new Error("Sign in first.");
    const { xdr } = await api<{ xdr: string }>("/api/tx", { source: address, action: { kind: "create", bounty } });
    const signed = await sign(xdr);
    const r = await api<{ hash: string; id: number }>("/api/tx/send", { xdr: signed, bounty });
    void refresh();
    return r;
  }, [address, sign, refresh]);

  const value = useMemo<Wallet>(() => ({
    address, via, account, signInOpen,
    openSignIn: () => setSignInOpen(true),
    closeSignIn: () => setSignInOpen(false),
    connectFreighter: async () => {
      const r = await requestAccess();
      if (r.error || !r.address) throw new Error(r.error?.message ?? "Freighter isn't installed or was closed.");
      localStorage.setItem(FREIGHTER_KEY, r.address);
      setFreighter(r.address);
      setSignInOpen(false);
    },
    signInWithCavos: () => { setSignInOpen(false); cavos.openModal(); },
    startTestnetKey: () => {
      const kp = Keypair.random();
      localStorage.setItem(BURNER_KEY, kp.secret());
      setBurner(kp);
      setSignInOpen(false);
    },
    signOut: () => {
      localStorage.removeItem(FREIGHTER_KEY);
      localStorage.removeItem(BURNER_KEY);
      setFreighter(null);
      setBurner(null);
      if (cavos.isAuthenticated) cavos.logout();
    },
    prepare, run, post, refresh,
  }), [address, via, account, signInOpen, cavos, prepare, run, post, refresh]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {signInOpen && <SignInDialog />}
    </Ctx.Provider>
  );
}

function SignInDialog() {
  const w = useWallet();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && w.closeSignIn();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [w]);
  return (
    <div className="dialog-backdrop" onClick={w.closeSignIn}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="signin-title" onClick={(e) => e.stopPropagation()}>
        <h2 id="signin-title">Sign in to Lonca</h2>
        <p className="muted">You need a Stellar account to enter bounties and get paid. Network fees are on us.</p>
        <button className="choice" onClick={w.signInWithCavos} autoFocus>
          <strong>Email or Google</strong>
          <span>We make a Stellar wallet for you with Cavos. No seed phrase, no extension.</span>
        </button>
        <button className="choice" onClick={() => w.connectFreighter().catch((e) => setError(e.message))}>
          <strong>Freighter</strong>
          <span>Use the browser wallet you already have, set to Testnet.</span>
        </button>
        <button className="choice choice-quiet" onClick={w.startTestnetKey}>
          <strong>Try it instantly</strong>
          <span>A testnet key kept in this browser. Good for a quick look; it is gone when you sign out.</span>
        </button>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="dialog-close" onClick={w.closeSignIn} aria-label="Close">×</button>
      </div>
    </div>
  );
}

/** The nav's account control: a sign-in button, or the signed-in address with a small menu. */
export function WalletButton() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  if (!w.address) return <button className="btn btn-gold btn-sm" onClick={w.openSignIn}>Sign in</button>;
  return (
    <div className="acct">
      <button className="acct-chip" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="mono">{w.address.slice(0, 4)}…{w.address.slice(-4)}</span>
        {w.account?.trusts && <span className="acct-bal">{w.account.usdc.toFixed(2)} USDC</span>}
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <p className="muted">Signed in with {w.via === "cavos" ? "Cavos" : w.via === "freighter" ? "Freighter" : "a testnet key in this browser"}</p>
          <a role="menuitem" href="/me">Your account</a>
          <a role="menuitem" href={`/u/${w.address}`}>Public profile</a>
          <a role="menuitem" href={`https://stellar.expert/explorer/testnet/account/${w.address}`} target="_blank" rel="noreferrer">View account</a>
          <button role="menuitem" onClick={() => { navigator.clipboard.writeText(w.address!); setOpen(false); }}>Copy address</button>
          <button role="menuitem" onClick={() => { w.signOut(); setOpen(false); }}>Sign out</button>
        </div>
      )}
    </div>
  );
}
