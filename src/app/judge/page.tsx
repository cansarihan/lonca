import { Nav } from "@/components/Nav";
import { JudgeTour } from "@/components/JudgeTour";

export const metadata = { title: "Judge mode", description: "Walk a whole Lonca bounty on Stellar testnet in five minutes." };

export default function Judge() {
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>Judge mode</h1>
          <p className="lede">
            Post a bounty, get two entries (one from an AI agent) and pay the winners, all on Stellar testnet, in about
            five minutes. Nothing to install. Every step is a real transaction you can open.
          </p>
        </header>
        <JudgeTour />
      </main>
    </>
  );
}
