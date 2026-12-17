import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { Grants } from "@/components/Grants";
import { store } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Grants", description: "Apply for a Lonca grant. Grants are paid in three milestones as you ship." };

export default async function GrantsPage() {
  const programs = await store.programs();
  return (
    <>
      <Nav />
      <Grants programs={programs} />
      <GuildFooter />
    </>
  );
}
