import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { SquareBoard } from "@/components/SquareBoard";
import { squareView } from "@/lib/server/square";
import { forumList } from "@/lib/server/forum";
import { faces as loadFaces } from "@/lib/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forum", description: "Share your project and your socials, back other builders for points, rent a stall in the bazaar and ask for free help." };

export default async function Forum() {
  const [view, threads, faces] = await Promise.all([squareView(null), forumList(), loadFaces()]);
  return (
    <>
      <Nav />
      <SquareBoard initial={view} faces={faces} threads={threads} />
      <GuildFooter />
    </>
  );
}
