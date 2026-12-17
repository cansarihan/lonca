import Link from "next/link";
import { Nav } from "@/components/Nav";
import { i18n } from "@/lib/server/lang";

/** The tab reads "Page not found · Lonca"; the layout's title template adds the brand. */
export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Page not found") };
}

export default async function NotFound() {
  const { t } = await i18n();
  return (
    <>
      <Nav />
      <main className="page me-empty">
        <h1>{t("Nothing here")}</h1>
        <p className="lede">{t("That bounty or page doesn't exist. Every bounty that does is on the board, with its prize already locked.")}</p>
        <Link href="/app" className="btn btn-gold">{t("Browse bounties")}</Link>
      </main>
    </>
  );
}
