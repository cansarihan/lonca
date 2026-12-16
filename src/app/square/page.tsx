import type { Metadata } from "next";
import { Nav } from "@/components/Nav";
import { GuildFooter } from "@/components/GuildFooter";
import { SquareBoard } from "@/components/SquareBoard";
import { squareView } from "@/lib/server/square";
import { faces as loadFaces } from "@/lib/server/profile";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Square", description: "Share your project, back other builders, and earn points to put your own in the showcase." };

export default async function Square() {
  const [view, faces] = await Promise.all([squareView(null), loadFaces()]);
  return (
    <>
      <Nav />
      <SquareBoard initial={view} faces={faces} />
      <GuildFooter />
    </>
  );
}
