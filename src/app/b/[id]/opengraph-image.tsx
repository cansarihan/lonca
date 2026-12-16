import { ImageResponse } from "next/og";
import { loadEntry } from "@/lib/server/board";
import { Status } from "@/lib/server/lonca";
import { GREEN, INK, OgLogo, ogAssets } from "@/lib/server/og";
import { KIND_LABEL, usd } from "@/lib/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A Lonca bounty";

/** The card a bounty link unfurls into: title, prize, and that the prize is already locked. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const n = Number((await params).id);
  const b = Number.isInteger(n) && n > 0 ? await loadEntry(n).catch(() => null) : null;
  const open = b?.status === Status.Open;
  const { fonts, mascot } = await ogAssets();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: INK, padding: 56, fontFamily: "Bricolage", fontWeight: 600, color: "#f4f6f3" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, paddingRight: 48 }}>
          <OgLogo mascot={mascot} ink="#f4f6f3" />
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", fontSize: 26, color: "#a3aaa2" }}>
              {b ? `${b.sponsorName} · ${KIND_LABEL[b.kind]}${b.allowAgents ? " · agents welcome" : ""}` : "Bounty"}
            </div>
            <div style={{ display: "flex", fontSize: 60, fontWeight: 800, lineHeight: 1.06, letterSpacing: -1.5 }}>{b?.title ?? "Bounty not found"}</div>
          </div>
          <div style={{ display: "flex", fontSize: 24, color: "#a3aaa2" }}>Bounties on Stellar for builders and AI agents</div>
        </div>
        <div style={{ width: 340, display: "flex", flexDirection: "column", justifyContent: "space-between", background: GREEN, color: INK, borderRadius: 32, padding: 40 }}>
          <div style={{ display: "flex", fontSize: 24, fontWeight: 800 }}>{open ? "Prize" : "Paid"}</div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 110, fontWeight: 800, lineHeight: 1, letterSpacing: -3 }}>{b ? usd(b.total) : "–"}</div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 800, marginTop: 8 }}>USDC</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 800 }}>{open ? "Locked in escrow" : b ? "Paid out by the contract" : ""}</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
