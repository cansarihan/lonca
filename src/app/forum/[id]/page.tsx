import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { ForumThreadView } from "@/components/Forum";
import { forumThread } from "@/lib/server/forum";
import { faces as loadFaces } from "@/lib/server/profile";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const [th, { t }] = await Promise.all([forumThread((await params).id), i18n()]);
  return { title: th ? th.title : t("Bazaar") };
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
