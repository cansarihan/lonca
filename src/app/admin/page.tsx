import { Nav } from "@/components/Nav";
import { AdminPanel } from "@/components/AdminPanel";
import { GuildFooter } from "@/components/GuildFooter";

export const metadata = { title: "Admin", robots: { index: false } };

export default function Admin() {
  return (
    <>
      <Nav />
      <main className="page">
        <header className="post-head">
          <h1>Admin</h1>
          <p className="lede">Users, bounties, the Forum and the system in one place. Sign in with the team's admin username and password.</p>
        </header>
        <AdminPanel />
      </main>
      <GuildFooter />
    </>
  );
}
