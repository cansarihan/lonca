import Link from "next/link";
import { Mark } from "./Mark";
import { WalletButton } from "./wallet";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";
import { Bell } from "./Notifications";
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
        <Bell />
        <WalletButton />
      </div>
    </header>
  );
}
