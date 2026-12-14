import { Nav } from "@/components/Nav";
import { EventForm } from "@/components/EventForm";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { Status } from "@/lib/server/lonca";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create an event" };

export default async function NewEvent() {
  const board = await memo("board", 20, loadBoard);
  const options = board.filter((b) => b.listed && b.status === Status.Open).map((b) => ({ id: b.id, title: b.title, sponsor: b.sponsorName, total: b.total }));
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>Create an event</h1>
          <p className="lede">Group open bounties under one page for a hackathon or a bounty week. You sign the page with your account; nobody else can change it.</p>
        </header>
        <EventForm options={options} />
      </main>
    </>
  );
}
