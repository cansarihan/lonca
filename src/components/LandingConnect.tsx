"use client";
import Link from "next/link";
import { useWallet } from "./wallet";

/** The glowing call to action: sign in when signed out, straight into the app when signed in. */
export function LandingConnect() {
  const w = useWallet();
  if (w.address) return <Link href="/app" className="glow">Open the app</Link>;
  return <button type="button" className="glow" onClick={w.openSignIn}>Connect wallet</button>;
}
