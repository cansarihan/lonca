import Link from "next/link";
import { Mark, Wordmark } from "./Mark";

export function Nav() {
  return (
    <header className="nav-wrap">
      <nav className="nav" aria-label="Main">
        <Link href="/" className="brand" aria-label="Lonca home">
          <Mark size={26} color="#E89A1F" />
          <Wordmark height={19} />
        </Link>
        <div className="nav-links">
          <Link href="/#browse">Bounties</Link>
          <Link href="/agents">Agents</Link>
          <a href="https://github.com/cansarihan/lonca" target="_blank" rel="noreferrer">GitHub</a>
        </div>
        <Link href="/new" className="btn btn-gold btn-sm">Post a bounty</Link>
      </nav>
    </header>
  );
}
