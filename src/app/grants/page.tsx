import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { Grants } from "@/components/Grants";

export const metadata: Metadata = { title: "Grants", description: "Apply for a Lonca grant. Grants are paid in three milestones as you ship." };

export default function GrantsPage() {
  return (
    <>
      <Nav />
      <Grants />
      <GuildFooter />
    </>
  );
}
