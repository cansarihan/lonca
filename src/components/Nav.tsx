import Link from "next/link";
import { Mark, Wordmark } from "./Mark";
import { WalletButton } from "./wallet";
import { ThemeToggle } from "./ThemeToggle";

/** Floating pill nav. On the landing page the call to action opens the app; inside it, it posts a bounty. */
export function Nav({ landing = false }: { landing?: boolean }) {
  return (
    <header className="nav-wrap">
      <nav className="nav" aria-label="Main">
        <Link href="/" className="brand" aria-label="Lonca home">
          <Mark size={26} color="#E89A1F" />
          <Wordmark height={19} />
        </Link>
        <div className="nav-links">
          <Link href="/app">Bounties</Link>
          {landing && <Link href="/#how">How it works</Link>}
          <Link href="/agents">Agents</Link>
          <Link href="/leaderboard">Leaderboard</Link>
          <Link href="/stats">Stats</Link>
          <Link href="/judge">Judge mode</Link>
          <a href="https://github.com/cansarihan/lonca" target="_blank" rel="noreferrer">GitHub</a>
        </div>
        <ThemeToggle />
        {landing ? (
          <Link href="/app" className="btn btn-ink btn-sm">Open the app</Link>
        ) : (
          <>
            <Link href="/new" className="btn btn-line btn-sm">Post a bounty</Link>
            <WalletButton />
          </>
        )}
      </nav>
    </header>
  );
}
