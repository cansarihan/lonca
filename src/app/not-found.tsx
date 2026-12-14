import Link from "next/link";
import { Nav } from "@/components/Nav";

export default function NotFound() {
  return (
    <>
      <Nav />
      <main className="page me-empty">
        <h1>Nothing here</h1>
        <p className="lede">That bounty or page doesn&apos;t exist. Every bounty that does is on the board, with its prize already locked.</p>
        <Link href="/app" className="btn btn-gold">Browse bounties</Link>
      </main>
    </>
  );
}
