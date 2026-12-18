import { ImageResponse } from "next/og";
import { loadBoard, loadMine } from "@/lib/server/board";
import { memo } from "@/lib/server/memo";
import { store } from "@/lib/server/store";
import { isActor as isAccount } from "@/lib/server/tx";
import { GREEN, INK, OgLogo, ogAssets } from "@/lib/server/og";
import { short, usd } from "@/lib/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A builder on Lonca";

/** What a profile link unfurls into: who, what they won, and how often they entered. */
export default async function Image({ params }: { params: Promise<{ address: string }> }) {
  const { address } = await params;
  const { fonts, mascot } = await ogAssets();
  const ok = isAccount(address);
  const board = ok ? await memo("board", 20, loadBoard).catch(() => []) : [];
  const mine = ok ? await loadMine(address, board).catch(() => null) : null;
  const profile = ok ? await store.profile(address) : null;
  const earned = mine?.wins.reduce((a, w) => a + w.amount, 0) ?? 0;
  const stat = (label: string, value: string) => (
    <div style={{ display: "flex", flexDirection: "column", padding: "22px 28px", borderRadius: 24, background: "#1b1e1b", minWidth: 220 }}>
      <div style={{ display: "flex", fontSize: 22, color: "#a3aaa2" }}>{label}</div>
      <div style={{ display: "flex", fontSize: 56, fontWeight: 800, letterSpacing: -2, color: "#f4f6f3" }}>{value}</div>
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: INK, padding: 60, fontFamily: "Bricolage", fontWeight: 600, color: "#f4f6f3" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <OgLogo mascot={mascot} ink="#f4f6f3" />
          <div style={{ display: "flex", fontSize: 22, fontWeight: 800, background: GREEN, color: INK, padding: "10px 20px", borderRadius: 999 }}>Read from the contract</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", fontSize: 80, fontWeight: 800, letterSpacing: -3, lineHeight: 1 }}>{profile?.name ?? (ok ? short(address) : "Unknown account")}</div>
          {profile?.bio && <div style={{ display: "flex", fontSize: 28, color: "#a3aaa2", maxWidth: 1000 }}>{profile.bio.slice(0, 110)}</div>}
        </div>
        <div style={{ display: "flex", gap: 18 }}>
          {stat("Won", `${usd(earned)} USDC`)}
          {stat("Wins", String(mine?.wins.length ?? 0))}
          {stat("Entries", String(mine?.entries.length ?? 0))}
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
