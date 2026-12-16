import { Nav } from "@/components/Nav";
import { GrantReview } from "@/components/GrantReview";
import { GuildFooter } from "@/components/GuildFooter";

export const metadata = { title: "Review grants", robots: { index: false } };

export default function ReviewGrants() {
  return (
    <>
      <Nav />
      <main className="page">
        <header className="post-head">
          <h1>Review grants</h1>
          <p className="lede">Shortlist, approve or decline applications. Approved grants are paid in three milestones, each a USDC payment you sign; Lonca checks it on Stellar before recording it.</p>
        </header>
        <GrantReview />
      </main>
      <GuildFooter />
    </>
  );
}
