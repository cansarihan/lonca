"use client";
import Link from "next/link";
import { useWallet } from "./wallet";
import { useT } from "./LangProvider";

/** On the public sponsor page: a way into your own sponsor panel, shown only when signed in. */
export function SponsorPanelLink() {
  const w = useWallet();
  const { t } = useT();
  if (!w.address) return <Link href="/app" className="btn btn-line">{t("See open bounties")}</Link>;
  return <Link href="/me/sponsor" className="btn btn-line">{t("Open your sponsor panel")}</Link>;
}
