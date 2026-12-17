"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "./LangProvider";

const LINKS = [
  { href: "/app", key: "bounties", match: ["/app", "/b/", "/new"] },
  { href: "/forum", key: "forum", match: ["/forum", "/square"] },
  { href: "/grants", key: "grants", match: ["/grants"] },
  { href: "/leaderboard", key: "masters", match: ["/leaderboard", "/u/"] },
  { href: "/sponsor", key: "sponsor", match: ["/sponsor"] },
] as const;
type Labels = Record<(typeof LINKS)[number]["key"], string>;

/** Segmented section switcher; the current section is the filled pill. */
export function NavLinks({ labels }: { labels: Labels }) {
  const path = usePathname() ?? "";
  const { t } = useT();
  return (
    <nav className="gnav-seg" aria-label={t("Main")}>
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match.some((m) => path === m || path.startsWith(m.endsWith("/") ? m : `${m}/`)) ? "page" : undefined}>{labels[l.key]}</Link>
      ))}
    </nav>
  );
}
