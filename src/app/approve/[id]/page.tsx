import { Nav } from "@/components/Nav";
import { Approve } from "@/components/Approve";
import { i18n } from "@/lib/server/lang";

export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Approve a transaction") };
}

export default async function ApprovePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { t } = await i18n();
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>{t("Approve a transaction")}</h1>
          <p className="lede">{t("A shared sponsor account needs more than one signature. Check what it does, then sign with your own wallet.")}</p>
        </header>
        <Approve id={id} />
      </main>
    </>
  );
}
