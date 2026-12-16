import Link from "next/link";
import { Mark } from "./Mark";
import { WalletButton } from "./wallet";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";
import { mascot } from "@/lib/server/mascot";

/** The app header: logo pill, segmented sections, search, theme, notifications and the account. */
export function Nav() {
  const { still } = mascot();
  return (
    <header className="gnav">
      <Link href="/" className="gnav-brand" aria-label="Lonca home">
        <span className="gnav-logo">{still ? <img src={still} alt="" width={18} height={25} /> : <Mark size={24} color="#0b0c0b" />}</span>
        Lonca
      </Link>
      <NavLinks />
      <div className="gnav-end">
        <form action="/app" role="search" className="gnav-search">
          <label htmlFor="gnav-q" className="sr">Search bounties</label>
          <input id="gnav-q" type="search" name="q" placeholder="Search bounties, sponsors or skills" />
        </form>
        <ThemeToggle />
        <Link href="/me/transfers" className="gnav-icon" aria-label="Your activity">
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 3 7 3 7H3s3-1 3-7" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
        </Link>
        <WalletButton />
      </div>
    </header>
  );
}
