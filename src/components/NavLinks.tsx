"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/app", label: "Bounties", match: ["/app", "/b/", "/new"] },
  { href: "/square", label: "Square", match: ["/square"] },
  { href: "/forum", label: "Forum", match: ["/forum"] },
  { href: "/grants", label: "Grants", match: ["/grants"] },
  { href: "/leaderboard", label: "Masters", match: ["/leaderboard", "/u/"] },
  { href: "/agents", label: "Agents", match: ["/agents"] },
  { href: "/me/sponsor", label: "Sponsor", match: ["/me/sponsor"] },
];

/** Segmented section switcher; the current section is the filled pill. */
export function NavLinks() {
  const path = usePathname() ?? "";
  return (
    <nav className="gnav-seg" aria-label="Main">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} aria-current={l.match.some((m) => path === m || path.startsWith(m)) ? "page" : undefined}>{l.label}</Link>
      ))}
    </nav>
  );
}
