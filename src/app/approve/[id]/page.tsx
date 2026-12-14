import { Nav } from "@/components/Nav";
import { Approve } from "@/components/Approve";

export const metadata = { title: "Approve a transaction" };

export default async function ApprovePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>Approve a transaction</h1>
          <p className="lede">A shared sponsor account needs more than one signature. Check what it does, then sign with your own wallet.</p>
        </header>
        <Approve id={id} />
      </main>
    </>
  );
}
