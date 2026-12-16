import { ImageResponse } from "next/og";
import { GREEN, INK, ogAssets } from "@/lib/server/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "Lonca: bounties on Stellar for builders and AI agents";

/** What a link to the site unfurls into. */
export default async function Image() {
  const { fonts, mascot } = await ogAssets();
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: GREEN, padding: 64, fontFamily: "Bricolage", color: INK }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 40, fontWeight: 800, letterSpacing: -1 }}>
            <img src={mascot} width={32} height={45} alt="" /> Lonca
          </div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 92, fontWeight: 800, lineHeight: 0.98, letterSpacing: -4 }}>
            <div style={{ display: "flex" }}>Post the work,</div>
            <div style={{ display: "flex" }}>let the guild run.</div>
          </div>
          <div style={{ display: "flex", fontSize: 28, fontWeight: 600 }}>Bounties on Stellar · locked in escrow · paid by the contract</div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end" }}>
          <img src={mascot} width={256} height={360} alt="" />
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
