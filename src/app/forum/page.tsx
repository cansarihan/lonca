import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { SquareBoard } from "@/components/SquareBoard";
import { squareView } from "@/lib/server/square";
import { forumList } from "@/lib/server/forum";
import { faces as loadFaces } from "@/lib/server/profile";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await i18n();
  return { title: t("Bazaar"), description: t("Share your project and your socials, back other builders for points, rent a stall in the bazaar and ask for free help.") };
}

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
