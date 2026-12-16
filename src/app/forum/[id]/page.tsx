import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { ForumThreadView } from "@/components/Forum";
import { forumThread } from "@/lib/server/forum";
import { faces as loadFaces } from "@/lib/server/profile";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const t = await forumThread((await params).id);
  return { title: t ? t.title : "Forum" };
}

export default async function ForumPost({ params }: { params: Promise<{ id: string }> }) {
  const [t, faces] = await Promise.all([forumThread((await params).id), loadFaces()]);
  if (!t) notFound();
  return (
    <>
      <Nav />
      <ForumThreadView initial={t} faces={faces} />
      <GuildFooter />
    </>
  );
}
