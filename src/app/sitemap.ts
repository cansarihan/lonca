import type { MetadataRoute } from "next";
import { loadBoard } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";

const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://loncaapp.live";

/** Public pages and every listed bounty. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/app", "/forum", "/grants", "/leaderboard", "/agents", "/stats", "/judge"].map((p) => ({ url: `${site}${p}`, changeFrequency: "daily" as const }));
  const board = await memo("board", 20, loadBoard).catch(() => []);
  return [...pages, ...board.filter((b) => b.listed).map((b) => ({ url: `${site}/b/${b.id}`, changeFrequency: "hourly" as const }))];
}
