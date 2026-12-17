"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useWallet } from "./wallet";
import { Identicon } from "./bits";
import { useT } from "./LangProvider";

const TABS = ["/me", "/me/notifications", "/me/transfers", "/me/sponsor", "/me/profile"] as const;

/** Header and tabs shared by the account pages; asks to sign in when nobody is. */
export function MeShell({ children }: { children: ReactNode }) {
  const w = useWallet();
  const path = usePathname();
  const { t } = useT();
  const label: Record<(typeof TABS)[number], string> = {
    "/me": t("Overview"), "/me/notifications": t("Notifications"), "/me/transfers": t("Transfers"),
    "/me/sponsor": t("Sponsor dashboard"), "/me/profile": t("Edit profile"),
  };
  if (!w.address) {
    return (
      <section className="me-empty">
        <h1>{t("Your account")}</h1>
        <p className="lede">{t("Sign in to see what you've won, your transfers, the bounties you've entered and funded, and to edit your profile.")}</p>
        <button className="btn btn-gold" onClick={w.openSignIn}>{t("Sign in")}</button>
      </section>
    );
  }
  const p = w.profile;
  return (
    <>
      <header className="me-head">
        <Identicon address={w.address} size={64} src={p?.avatarUrl} />
        <div className="me-who">
          <h1>{p?.name ?? t("Your account")}</h1>
          {p?.bio && <p className="me-bio">{p.bio}</p>}
          <span className="mono muted me-addr">{w.address}</span>
        </div>
        <Link href={`/u/${w.address}`} className="btn btn-line btn-sm me-public">{t("View public profile")}</Link>
      </header>
      <nav className="tabs me-tabs" aria-label={t("Account")}>
        {TABS.map((href) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label[href]}</Link>
        ))}
      </nav>
      {children}
    </>
  );
}
