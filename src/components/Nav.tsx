import Link from "next/link";
import { WalletButton } from "./wallet";
import { ThemeToggle } from "./ThemeToggle";
import { NavLinks } from "./NavLinks";
import { Bell } from "./Notifications";
import { CommandMenu, SearchTrigger } from "./CommandMenu";
import { mascot } from "@/lib/server/mascot";
import { lang as loadLang } from "@/lib/server/lang";
import { DICT } from "@/lib/i18n";
import { LangSwitch } from "./LangSwitch";

/** The app header: logo pill, segmented sections, search, theme, notifications and the account. */
export async function Nav() {
  const { still } = mascot();
  const lang = await loadLang();
  return (
    <header className="gnav">
      <Link href="/" className="gnav-brand" aria-label="Lonca home">
        <span className="gnav-logo"><img src={still ?? "/mascot/still.png"} alt="" width={18} height={25} /></span>
        Lonca
      </Link>
      <NavLinks labels={DICT[lang].nav} />
      <div className="gnav-end">
        <SearchTrigger />
        <CommandMenu />
        <LangSwitch current={lang} />
        <ThemeToggle />
        <Bell />
        <WalletButton />
      </div>
    </header>
  );
}
