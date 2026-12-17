"use client";
import Link from "next/link";
import { useWallet } from "./wallet";
import { useT } from "./LangProvider";

/** The glowing call to action: sign in when signed out, straight into the app when signed in. */
export function LandingConnect() {
  const w = useWallet();
  const { t } = useT();
  if (w.address) return <Link href="/app" className="glow">{t("Open the app")}</Link>;
  return <button type="button" className="glow" onClick={w.openSignIn}>{t("Connect wallet")}</button>;
}
