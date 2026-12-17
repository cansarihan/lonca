import { Nav } from "@/components/Nav";
import { EventForm } from "@/components/EventForm";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { Status } from "@/lib/server/lonca";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";
export async function generateMetadata() {
  const { t } = await i18n();
  return { title: t("Create an event") };
}

export default async function NewEvent() {
  const { t } = await i18n();
  const board = await memo("board", 20, loadBoard);
  const options = board.filter((b) => b.listed && b.status === Status.Open).map((b) => ({ id: b.id, title: b.title, sponsor: b.sponsorName, total: b.total }));
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>{t("Create an event")}</h1>
          <p className="lede">{t("Group open bounties under one page for a hackathon or a bounty week. You sign the page with your account; nobody else can change it.")}</p>
        </header>
        <EventForm options={options} />
      </main>
    </>
  );
}
