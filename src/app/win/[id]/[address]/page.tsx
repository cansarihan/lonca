import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { loadWin } from "@/lib/server/win";
import { short } from "@/lib/format";
import { placeT } from "@/lib/placeT";
import { i18n } from "@/lib/server/lang";
import type { T } from "@/lib/t";

/** "1st place" or "an equal share", in the visitor's language. */
const placeLabel = (t: T, rank: number) => (rank === 0 ? t("an equal share") : t("{place} place", { place: placeT(t, rank - 1, false) }));
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string; address: string }> }) {
  const { id, address } = await params;
  const w = await loadWin(Number(id), address);
  const { t, f } = await i18n();
  if (!w) return { title: t("Win") };
  const who = w.name ?? short(w.address);
  return {
    title: t("{name} won {amount} USDC", { name: who, amount: f.usd(w.amount) }),
    description: t("{place} in “{title}”, paid by the Lonca contract on Stellar.", { place: placeLabel(t, w.rank), title: w.title }),
  };
}

/** A shareable page for one win. The picture is the link's preview card. */
export default async function WinPage({ params }: { params: Promise<{ id: string; address: string }> }) {
  const { id, address } = await params;
  const w = await loadWin(Number(id), address);
  if (!w) notFound();
  const { t, f } = await i18n();
  const who = w.name ?? short(w.address);
  const url = `${siteUrl()}/win/${w.id}/${w.address}`;
  const text = t("I won {place} ({amount} USDC) in “{title}” on @loncaapp. The prize was locked in escrow before I started.", { place: placeLabel(t, w.rank), amount: f.usd(w.amount), title: w.title });
  return (
    <>
      <Nav />
      <main className="page win-page">
        <img className="win-card" src={`/win/${w.id}/${w.address}/opengraph-image`} alt={t("{name} won {amount} USDC", { name: who, amount: f.usd(w.amount) })} width={1200} height={630} />
        <div className="win-actions">
          <a className="btn btn-gold" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">{t("Share on X")}</a>
          <a className="btn btn-line" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer">{t("Share on LinkedIn")}</a>
          <Link className="btn btn-line" href={`/b/${w.id}`}>{t("See the bounty")}</Link>
          <Link className="btn btn-line" href={`/u/${w.address}`}>{t("{name}'s profile", { name: who })}</Link>
        </div>
        <p className="muted small">{t("The amount is what the contract paid this address, after Trustless Work's 0.3%. Anyone can check it in the bounty's on-chain history.")}</p>
      </main>
    </>
  );
}
