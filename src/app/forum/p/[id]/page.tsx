import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { ProjectPage } from "@/components/ProjectPage";
import { squareView } from "@/lib/server/square";
import { faces as loadFaces } from "@/lib/server/profile";
import { i18n } from "@/lib/server/lang";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const id = decodeURIComponent((await params).id);
  const p = (await squareView(null)).projects.find((x) => x.id === id);
  const { t } = await i18n();
  return p ? { title: p.name, description: p.blurb } : { title: t("Bazaar") };
}

export default async function ForumProject({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  const [view, faces] = await Promise.all([squareView(null), loadFaces()]);
  if (!view.projects.some((p) => p.id === id)) notFound();
  return (
    <>
      <Nav />
      <ProjectPage id={id} initial={view} faces={faces} />
      <GuildFooter />
    </>
  );
}
