"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useWallet } from "./wallet";
import { Identicon } from "./bits";

const TABS = [
  { href: "/me", label: "Overview" },
  { href: "/me/notifications", label: "Notifications" },
  { href: "/me/transfers", label: "Transfers" },
  { href: "/me/sponsor", label: "Sponsor dashboard" },
  { href: "/me/profile", label: "Edit profile" },
];

/** Header and tabs shared by the account pages; asks to sign in when nobody is. */
export function MeShell({ children }: { children: ReactNode }) {
  const w = useWallet();
  const path = usePathname();
  if (!w.address) {
    return (
      <section className="me-empty">
        <h1>Your account</h1>
        <p className="lede">Sign in to see what you&apos;ve won, your transfers, the bounties you&apos;ve entered and funded, and to edit your profile.</p>
        <button className="btn btn-gold" onClick={w.openSignIn}>Sign in</button>
      </section>
    );
  }
  const p = w.profile;
  return (
    <>
      <header className="me-head">
        <Identicon address={w.address} size={64} src={p?.avatarUrl} />
        <div className="me-who">
          <h1>{p?.name ?? "Your account"}</h1>
          {p?.bio && <p className="me-bio">{p.bio}</p>}
          <span className="mono muted me-addr">{w.address}</span>
        </div>
        <Link href={`/u/${w.address}`} className="btn btn-line btn-sm me-public">View public profile</Link>
      </header>
      <nav className="tabs me-tabs" aria-label="Account">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} aria-current={path === t.href ? "page" : undefined}>{t.label}</Link>
        ))}
      </nav>
      {children}
    </>
  );
}
