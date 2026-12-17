import Link from "next/link";
import { contractId } from "@/lib/server/lonca";
import { expert, short } from "@/lib/format";
import { BuiltOnStellar } from "./StellarLogo";
import { i18n } from "@/lib/server/lang";

/** The footer every app page shares: where things run, the contract, and the independence note. */
export async function GuildFooter() {
  const { t } = await i18n();
  return (
    <footer className="gfoot">
      <BuiltOnStellar height={22} />
      <div className="gfoot-links">
        <span><span className="dot" /> {t("Stellar testnet")}</span>
        <a href={expert("contract", contractId())} target="_blank" rel="noreferrer" className="mono">{t("Contract {id}", { id: short(contractId()) })}</a>
        <Link href="/stats">{t("Stats")}</Link>
        <Link href="/status">{t("Status")}</Link>
        <Link href="/judge">{t("Judge mode")}</Link>
        <Link href="/agents">{t("Agents")}</Link>
        <Link href="/events">{t("Events")}</Link>
        <a href="https://github.com/cansarihan/lonca" target="_blank" rel="noreferrer">GitHub</a>
      </div>
      <p>{t("Escrow by Trustless Work, rates by Reflector, payouts by Gaian. Lonca runs on the Stellar network and is an independent project; it is not affiliated with, endorsed or sponsored by the Stellar Development Foundation. Stellar and the Stellar logo are trademarks of the Stellar Development Foundation.")}</p>
    </footer>
  );
}
