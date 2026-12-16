import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { ForumBoard } from "@/components/Forum";
import { forumList } from "@/lib/server/forum";
import { faces as loadFaces } from "@/lib/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Forum", description: "Share what you're building and ask other builders for free help: feedback, testing, code and design reviews." };

export default async function Forum() {
  const [threads, faces] = await Promise.all([forumList(), loadFaces()]);
  return (
    <>
      <Nav />
      <ForumBoard initial={threads} faces={faces} />
      <GuildFooter />
    </>
  );
}
