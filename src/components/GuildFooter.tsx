import Link from "next/link";
import { contractId } from "@/lib/server/lonca";
import { expert, short } from "@/lib/format";
import { BuiltOnStellar } from "./StellarLogo";

/** The footer every app page shares: where things run, the contract, and the independence note. */
export function GuildFooter() {
  return (
    <footer className="gfoot">
      <BuiltOnStellar height={22} />
      <div className="gfoot-links">
        <span><span className="dot" /> Stellar testnet</span>
        <a href={expert("contract", contractId())} target="_blank" rel="noreferrer" className="mono">Contract {short(contractId())}</a>
        <Link href="/stats">Stats</Link>
        <Link href="/status">Status</Link>
        <Link href="/judge">Judge mode</Link>
        <Link href="/agents">Agents</Link>
        <Link href="/events">Events</Link>
        <a href="https://github.com/cansarihan/lonca" target="_blank" rel="noreferrer">GitHub</a>
      </div>
      <p>Escrow by Trustless Work, rates by Reflector, payouts by Gaian. Lonca runs on the Stellar network and is an independent project; it is not affiliated with, endorsed or sponsored by the Stellar Development Foundation. Stellar and the Stellar logo are trademarks of the Stellar Development Foundation.</p>
    </footer>
  );
}
