"use client";
/**
 * One wallet surface for the app. People sign in with email or Google through
 * Cavos (a self-custodial Stellar account, no seed phrase), connect Freighter, or
 * try it instantly with a testnet key kept in this browser, or use a passkey
 * (Face ID, Touch ID, Windows Hello) whose PRF output is the account's key.
 * Either way the server builds the transaction, the wallet signs it, and the
 * platform pays the network fee.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Identicon } from "./bits";
import { CavosProvider, useCavos } from "@cavos/kit/react";
import { requestAccess, signTransaction } from "@stellar/freighter-api";
import { connectKit, disconnectKit, kitWalletName, saved as savedKit, signWithKit } from "@/lib/walletsKit";
import { Keypair, TransactionBuilder } from "@stellar/stellar-sdk";
import { createPasskey, passkeySupported, unlockPasskey } from "@/lib/passkey";
import { sealKeyFrom, sealKeyTx } from "@/lib/seal";

const NETWORK_PASSPHRASE = "Test SDF Network ; September 2015";
const USDC = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" };
const FREIGHTER_KEY = "lonca:freighter";
const BURNER_KEY = "lonca:testnet-key";
/** The passkey's credential id and the address it unlocks. Not the key: that is derived on demand. */
const PASSKEY = "lonca:passkey";

export type Action =
  | { kind: "submit"; id: number; link?: string; note?: string; agent?: boolean; team?: { to: string; bps: number }[] }
  | { kind: "award"; id: number; winners: string[]; places?: number[] }
  | { kind: "claim"; id: number; submitter: string }
  | { kind: "reject"; id: number; submitter: string }
  | { kind: "settle"; id: number }
  | { kind: "domain"; domain: string }
  | { kind: "dispute"; id: number }
  | { kind: "unenter"; id: number }
  | { kind: "extend"; id: number; days: number }
  | { kind: "withdraw"; to: string; amount: number; memo?: string }
  | { kind: "cosigners"; cosigners: string[]; threshold: number };

/** What a confirmed transaction says in the corner toast, by action. */
const DONE: Record<Action["kind"], string> = {
  submit: "Entry recorded", award: "Winners paid", claim: "Split paid", reject: "Marked as spam", settle: "Prize settled",
  domain: "Domain linked", dispute: "Appeal filed", unenter: "Entry withdrawn, bond back", extend: "Deadline moved",
  withdraw: "USDC sent", cosigners: "Co-signers saved",
};
type Toast = { id: number; text: string; tx?: string };

export type NewBounty = {
  title: string; category: "content" | "design" | "code" | "bug"; prizes: number[]; days: number; allowAgents: boolean;
  brief: { sponsorName: string; sponsorUrl?: string; description: string; requirements: string[]; skills: string[]; sealKey?: string; buildersOnly?: boolean };
  /** Prizes are in this currency; the contract converts them at Reflector's price. */
  currency?: "ARS" | "BRL" | "MXN" | "EUR" | "GBP" | "CAD" | "CHF" | "THB";
  /** Reachable by link only; left off the board. */
  unlisted?: boolean;
};

type Account = { exists: boolean; trusts: boolean; usdc: number; xlm: number };

/** Thrown when a shared account's transaction is waiting for co-signers instead of being sent. */
export class ApprovalNeeded extends Error {
  name = "ApprovalNeeded";
  constructor(public id: string, public have: number, public need: number) {
    super(`Waiting for ${need - have} more approval${need - have === 1 ? "" : "s"} from your co-signers.`);
  }
}
type Sent = { hash?: string; id?: number; pending?: string; have?: number; need?: number };

type Wallet = {
  address: string | null;
  via: "cavos" | "freighter" | "kit" | "burner" | "passkey" | null;
  account: Account | null;
  signInOpen: boolean;
  openSignIn: () => void;
  closeSignIn: () => void;
  connectFreighter: () => Promise<void>;
  /** xBull, Lobstr, Albedo, Hana and others through Stellar Wallets Kit. */
  connectWallets: () => Promise<void>;
  /** The wallet's display name, e.g. "Freighter" or "Xbull". */
  walletName: string | null;
  signInWithCavos: () => void;
  /** A fresh testnet key kept in this browser, for trying Lonca without any account. */
  startTestnetKey: () => void;
  /** Create a passkey (or use one made before) and sign in with the account it derives. */
  signInWithPasskey: (fresh: boolean) => Promise<void>;
  signOut: () => void;
  /** Make sure the account exists, trusts USDC and has test USDC: for a bond, or `sponsor` USDC to fund a prize. */
  prepare: (step?: (s: string) => void, sponsor?: number, payWith?: "usdc" | "xlm") => Promise<void>;
  /** Build, sign and send a Lonca call. Returns the transaction hash. */
  run: (action: Action) => Promise<string>;
  /** Lock the prize and publish a bounty. Returns its id. */
  post: (bounty: NewBounty) => Promise<{ hash: string; id: number }>;
  refresh: () => Promise<void>;
  /** The signed-in person's saved profile, once loaded. */
  profile: MyProfile | null;
  /** The key bug reports are sealed to: derived from one signature over a fixed, never-submitted transaction. */
  sealKey: () => Promise<{ secret: Uint8Array; publicKey: string }>;
  /** Sign a transaction with whichever wallet is signed in. */
  signXdr: (xdr: string) => Promise<string>;
  /** Sign and save a profile change. `avatar`: a data URL, null to remove, undefined to keep. */
  saveProfile: (p: ProfileDraft) => Promise<void>;
  /** Signed write: POST `body` to `path`, sign the proof it returns, POST again with the signature. */
  signedPost: <T>(path: string, body: Record<string, unknown>) => Promise<T>;
};

export type MyProfile = { name?: string; bio?: string; links?: { x?: string; github?: string; site?: string; passport?: string }; skills?: string[]; avatarUrl?: string };
export type ProfileDraft = { name: string; bio: string; links: { x: string; github: string; site: string; passport: string }; skills: string[]; avatar?: string | null };

const Ctx = createContext<Wallet | null>(null);

export function useWallet() {
  const w = useContext(Ctx);
  if (!w) throw new Error("useWallet outside <WalletProvider>");
  return w;
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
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
        // One fixed OAuth callback, registered in the Cavos dashboard; the default (the current page) changes per page.
        redirectUri: typeof window === "undefined" ? undefined : `${window.location.origin}${CAVOS_PAGE}`,
      }}
      modal={{ appName: "Lonca", providers: ["google", "email"], primaryColor: "#121110", theme: "light", radius: 14 }}
    >
      <Inner>{children}</Inner>
    </CavosProvider>
  );
}

const CAVOS_PAGE = "/app";
const CAVOS_RETURN = "lonca:cavos-return";

function Inner({ children }: { children: ReactNode }) {
  const cavos = useCavos();
  const [freighter, setFreighter] = useState<string | null>(null);
  const [kitAddr, setKitAddr] = useState<string | null>(null);
  const [burner, setBurner] = useState<Keypair | null>(null);
  const [passkey, setPasskey] = useState<{ id: string; address: string } | null>(null);
  // The derived key lives in memory only; after a reload the first signature asks for the passkey again.
  const passkeyKp = useRef<Keypair | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [signInOpen, setSignInOpen] = useState(false);
  const [approval, setApproval] = useState<string | null>(null);

  useEffect(() => {
    setFreighter(localStorage.getItem(FREIGHTER_KEY));
    setKitAddr(savedKit()?.address ?? null);
    const s = localStorage.getItem(BURNER_KEY);
    if (s) { try { setBurner(Keypair.fromSecret(s)); } catch { localStorage.removeItem(BURNER_KEY); } }
    try { const pk = JSON.parse(localStorage.getItem(PASSKEY) ?? "null"); if (pk?.id && pk?.address) setPasskey(pk); } catch {}
  }, []);

  // Arriving from another page to sign in with Cavos: open the modal here, then go back once signed in.
  useEffect(() => {
    const u = new URL(window.location.href);
    if (u.pathname !== CAVOS_PAGE || u.searchParams.get("signin") !== "cavos") return;
    u.searchParams.delete("signin");
    window.history.replaceState(null, "", u.pathname + u.search);
    cavos.openModal();
  }, [cavos]);
  useEffect(() => {
    if (!cavos.isAuthenticated) return;
    const back = sessionStorage.getItem(CAVOS_RETURN);
    if (!back) return;
    sessionStorage.removeItem(CAVOS_RETURN);
    if (back.startsWith("/") && !back.startsWith("//") && back !== window.location.pathname) window.location.assign(back);
  }, [cavos.isAuthenticated]);

  const cavosAddress = cavos.isAuthenticated && cavos.wallet?.chain === "stellar" ? cavos.address : null;
  const address = cavosAddress ?? freighter ?? kitAddr ?? passkey?.address ?? burner?.publicKey() ?? null;
  const via = cavosAddress ? "cavos" : freighter ? "freighter" : kitAddr ? "kit" : passkey ? "passkey" : burner ? "burner" : null;

  const refresh = useCallback(async () => {
    if (!address) return setAccount(null);
    setAccount(await api<Account>(`/api/account?address=${address}`).catch(() => null));
  }, [address]);
  useEffect(() => { void refresh(); }, [refresh]);
  const [profile, setProfile] = useState<MyProfile | null>(null);
  useEffect(() => {
    setProfile(null);
    if (address) api<MyProfile>(`/api/profile?address=${address}`).then(setProfile).catch(() => {});
  }, [address]);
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
    if (via === "kit" && kitAddr) return signWithKit(xdr, kitAddr, NETWORK_PASSPHRASE);
    if (via === "passkey" && passkey) {
      if (!passkeyKp.current) {
        const { kp } = await unlockPasskey(passkey.id);
        if (kp.publicKey() !== passkey.address) throw new Error("That passkey belongs to a different account.");
        passkeyKp.current = kp;
      }
      const tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
      tx.sign(passkeyKp.current);
      return tx.toXDR();
    }
    if (via === "burner" && burner) {
      const tx = TransactionBuilder.fromXDR(xdr, NETWORK_PASSPHRASE);
      tx.sign(burner);
      return tx.toXDR();
    }
    throw new Error("Sign in first.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [via, freighter, kitAddr, burner, passkey, cavos]);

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

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toast = useCallback((text: string, tx?: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, tx }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 6000);
  }, []);

  const run = useCallback(async (action: Action) => {
    if (!address) throw new Error("Sign in first.");
    const { xdr } = await api<{ xdr: string }>("/api/tx", { source: address, action });
    const signed = await sign(xdr);
    const entry = action.kind === "submit" ? { link: action.link, note: action.note } : undefined;
    const r = await api<Sent>("/api/tx/send", { xdr: signed, entry });
    void refresh();
    if (r.pending) { setApproval(r.pending); throw new ApprovalNeeded(r.pending, r.have ?? 0, r.need ?? 2); }
    toast(DONE[action.kind], r.hash);
    return r.hash!;
  }, [address, sign, refresh, toast]);

  const post = useCallback(async (bounty: NewBounty) => {
    if (!address) throw new Error("Sign in first.");
    const { xdr } = await api<{ xdr: string }>("/api/tx", { source: address, action: { kind: "create", bounty } });
    const signed = await sign(xdr);
    const r = await api<Sent>("/api/tx/send", { xdr: signed, bounty });
    void refresh();
    if (r.pending) { setApproval(r.pending); throw new ApprovalNeeded(r.pending, r.have ?? 0, r.need ?? 2); }
    toast(`Prize locked · bounty #${r.id}`, r.hash);
    return { hash: r.hash!, id: r.id! };
  }, [address, sign, refresh, toast]);

  const saveProfile = useCallback(async (draft: ProfileDraft) => {
    if (!address) throw new Error("Sign in first.");
    const { xdr } = await api<{ xdr: string }>("/api/profile", { address, profile: draft });
    const saved = await api<MyProfile>("/api/profile", { address, profile: draft, signed: await sign(xdr) });
    setProfile(saved);
    toast("Profile saved");
  }, [address, sign, toast]);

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
    connectWallets: async () => {
      setSignInOpen(false);
      const s = await connectKit();
      setKitAddr(s.address);
    },
    walletName: via === "kit" ? kitWalletName() : null,
    signInWithCavos: () => {
      setSignInOpen(false);
      // The Cavos modal returns OAuth to the page it was opened on, and only /app is registered with Cavos.
      if (window.location.pathname === CAVOS_PAGE) return cavos.openModal();
      sessionStorage.setItem(CAVOS_RETURN, window.location.pathname + window.location.search);
      window.location.assign(`${CAVOS_PAGE}?signin=cavos`);
    },
    startTestnetKey: () => {
      const kp = Keypair.random();
      localStorage.setItem(BURNER_KEY, kp.secret());
      setBurner(kp);
      setSignInOpen(false);
    },
    signInWithPasskey: async (fresh: boolean) => {
      const { kp, id } = fresh ? await createPasskey() : await unlockPasskey();
      passkeyKp.current = kp;
      const pk = { id, address: kp.publicKey() };
      localStorage.setItem(PASSKEY, JSON.stringify(pk));
      setPasskey(pk);
      setSignInOpen(false);
    },
    signOut: () => {
      localStorage.removeItem(FREIGHTER_KEY);
      localStorage.removeItem(BURNER_KEY);
      localStorage.removeItem(PASSKEY);
      passkeyKp.current = null;
      setFreighter(null);
      if (kitAddr) void disconnectKit();
      setKitAddr(null);
      setBurner(null);
      setPasskey(null);
      if (cavos.isAuthenticated) cavos.logout();
    },
    prepare, run, post, refresh, profile, saveProfile,
    signedPost: async <T,>(path: string, body: Record<string, unknown>) => {
      if (!address) throw new Error("Sign in first.");
      const { xdr } = await api<{ xdr: string }>(path, { ...body, address });
      return api<T>(path, { ...body, address, signed: await sign(xdr) });
    },
    signXdr: sign,
    sealKey: async () => {
      if (!address) throw new Error("Sign in first.");
      return sealKeyFrom(await sign(sealKeyTx(address)));
    },
  }), [address, via, kitAddr, account, signInOpen, cavos, prepare, run, post, refresh, profile, saveProfile, sign]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {signInOpen && <SignInDialog />}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span className="toast-check" aria-hidden>✓</span>
            <span>{t.text}</span>
            {t.tx && <a href={`https://stellar.expert/explorer/testnet/tx/${t.tx}`} target="_blank" rel="noreferrer">View tx ↗</a>}
            <button type="button" aria-label="Dismiss" onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>×</button>
          </div>
        ))}
      </div>
      {approval && <ApprovalDialog id={approval} onClose={() => setApproval(null)} />}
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
        <button className="choice" onClick={() => w.connectWallets().catch((e) => setError(e?.message ?? "No wallet was connected."))}>
          <strong>Other Stellar wallets</strong>
          <span>xBull, Lobstr, Albedo, Hana, Rabet and other Stellar wallets.</span>
        </button>
        {passkeySupported() && (
          <div className="choice choice-split">
            <strong>Passkey</strong>
            <span>Face ID, Touch ID or Windows Hello. The passkey derives your Stellar key on this device; nothing is stored.</span>
            <div className="choice-actions">
              <button className="btn btn-ink btn-sm" onClick={() => w.signInWithPasskey(true).catch((e) => setError(e.message))}>Create a passkey</button>
              <button className="btn btn-line btn-sm" onClick={() => w.signInWithPasskey(false).catch((e) => setError(e.message))}>I have one</button>
            </div>
          </div>
        )}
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

/** The nav's account control: a sign-in button, or the account with a menu that opens on hover, focus or tap. */
export function WalletButton() {
  const w = useWallet();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (!w.address) return <button className="btn btn-gold btn-sm" onClick={w.openSignIn}>Sign in</button>;
  const show = () => { if (timer.current) clearTimeout(timer.current); setOpen(true); };
  const hide = () => { timer.current = setTimeout(() => setOpen(false), 180); };
  const short = `${w.address.slice(0, 4)}…${w.address.slice(-4)}`;
  const name = w.profile?.name;
  const via = w.via === "cavos" ? "Cavos" : w.via === "freighter" ? "Freighter" : w.via === "kit" ? (w.walletName ?? "Stellar wallet") : w.via === "passkey" ? "Passkey" : "Testnet key in this browser";
  const copy = () => { navigator.clipboard.writeText(w.address!); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  return (
    <div className="acct" onMouseEnter={show} onMouseLeave={hide} onFocus={show}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) hide(); }}
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <button className="acct-chip" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu">
        <Identicon address={w.address} size={26} src={w.profile?.avatarUrl} />
        <span className="acct-name">{name ?? <span className="mono">{short}</span>}</span>
        {w.account?.trusts && <span className="acct-bal">{w.account.usdc.toFixed(2)} USDC</span>}
      </button>
      {open && (
        <div className="acct-menu" role="menu">
          <div className="acct-menu-head">
            <Identicon address={w.address} size={44} src={w.profile?.avatarUrl} />
            <div>
              <strong>{name ?? "Your account"}</strong>
              <button className="acct-addr mono" onClick={copy} title="Copy address">{copied ? "Copied" : short}</button>
            </div>
          </div>
          <div className="acct-balances">
            <div><span>USDC</span><b>{(w.account?.usdc ?? 0).toFixed(2)}</b></div>
            <div><span>XLM</span><b>{(w.account?.xlm ?? 0).toFixed(2)}</b></div>
          </div>
          <nav className="acct-links">
            <a role="menuitem" href="/me">Overview</a>
            <a role="menuitem" href="/me#wins">Wins and earnings</a>
            <a role="menuitem" href="/me#entries">Your entries</a>
            <a role="menuitem" href="/me#posted">Bounties you funded</a>
            <a role="menuitem" href="/me/transfers">Transfers</a>
          </nav>
          <nav className="acct-links">
            <a role="menuitem" href="/me/profile">Edit profile</a>
            <a role="menuitem" href={`/u/${w.address}`}>View public profile</a>
            <a role="menuitem" href="/new">Post a bounty</a>
          </nav>
          <div className="acct-foot">
            <span className="muted">Signed in with {via}</span>
            <button role="menuitem" onClick={() => { w.signOut(); setOpen(false); }}>Sign out</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Shown when a shared account's transaction is held: the link to send to co-signers. */
function ApprovalDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? `/approve/${id}` : `${window.location.origin}/approve/${id}`;
  return (
    <div className="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="approval-title" onClick={onClose}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <h2 id="approval-title">Waiting for your co-signers</h2>
        <p className="muted">This account needs more than one signature, so the network won&apos;t accept the transaction yet. You signed it; send this link to your co-signers. It goes through as soon as enough of them approve, within an hour.</p>
        <div className="copy-row">
          <input readOnly value={url} className="mono" onFocus={(e) => e.currentTarget.select()} aria-label="Approval link" />
          <button className="btn btn-ink btn-sm" onClick={() => { navigator.clipboard.writeText(url); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button>
        </div>
        <a className="btn btn-line btn-block" href={`/approve/${id}`}>Open the approval page</a>
        <button className="dialog-close" onClick={onClose} aria-label="Close">×</button>
      </div>
    </div>
  );
}
