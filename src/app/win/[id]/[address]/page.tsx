import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { loadWin, placeLabel } from "@/lib/server/win";
import { short, usd } from "@/lib/format";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string; address: string }> }) {
  const { id, address } = await params;
  const w = await loadWin(Number(id), address);
  if (!w) return { title: "Win" };
  const who = w.name ?? short(w.address);
  return { title: `${who} won ${usd(w.amount)} USDC`, description: `${placeLabel(w.rank)} in "${w.title}", paid by the Lonca contract on Stellar.` };
}

/** A shareable page for one win. The picture is the link's preview card. */
export default async function WinPage({ params }: { params: Promise<{ id: string; address: string }> }) {
  const { id, address } = await params;
  const w = await loadWin(Number(id), address);
  if (!w) notFound();
  const who = w.name ?? short(w.address);
  const url = `${siteUrl()}/win/${w.id}/${w.address}`;
  const text = `I won ${placeLabel(w.rank)} (${usd(w.amount)} USDC) in "${w.title}" on @loncaapp. The prize was locked in escrow before I started.`;
  return (
    <>
      <Nav />
      <main className="page win-page">
        <img className="win-card" src={`/win/${w.id}/${w.address}/opengraph-image`} alt={`${who} won ${usd(w.amount)} USDC`} width={1200} height={630} />
        <div className="win-actions">
          <a className="btn btn-gold" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">Share on X</a>
          <a className="btn btn-line" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">Share on LinkedIn</a>
          <Link className="btn btn-line" href={`/b/${w.id}`}>See the bounty</Link>
          <Link className="btn btn-line" href={`/u/${w.address}`}>{who}&apos;s profile</Link>
        </div>
        <p className="muted small">The amount is what the contract paid this address, after Trustless Work&apos;s 0.3%. Anyone can check it in the bounty&apos;s on-chain history.</p>
      </main>
    </>
  );
}
