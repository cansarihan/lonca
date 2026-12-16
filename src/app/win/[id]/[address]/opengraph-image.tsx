import { ImageResponse } from "next/og";
import { loadWin, placeLabel } from "@/lib/server/win";
import { short, usd } from "@/lib/format";
import { GREEN, INK, ogAssets } from "@/lib/server/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A win on Lonca";


/** The card a win link unfurls into: who won, what place, how much the contract paid. */
export default async function Image({ params }: { params: Promise<{ id: string; address: string }> }) {
  const { id, address } = await params;
  const w = await loadWin(Number(id), address);
  const { fonts, mascot } = await ogAssets();
  const who = w?.name ?? (w ? short(w.address) : "");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: GREEN, padding: 64, fontFamily: "Bricolage", fontWeight: 600, color: INK }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 38, fontWeight: 800, letterSpacing: -1 }}>
            <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", width: 58, height: 58, borderRadius: 16, background: INK, overflow: "hidden" }}>
              <img src={mascot} width={29} height={45} alt="" />
            </div>
            Lonca
          </div>
          <div style={{ display: "flex", fontSize: 24, fontWeight: 700, background: INK, color: GREEN, padding: "10px 20px", borderRadius: 999 }}>
            Paid by the contract
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>{w ? `${who} won ${placeLabel(w.rank)}` : "No such win"}</div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 18 }}>
            <div style={{ display: "flex", fontSize: 180, fontWeight: 800, lineHeight: 1, letterSpacing: -4 }}>{w ? usd(w.amount) : "–"}</div>
            <div style={{ display: "flex", fontSize: 48, fontWeight: 800 }}>USDC</div>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", fontSize: 28 }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 820 }}>
            <div style={{ display: "flex", fontWeight: 800 }}>{w?.title ?? ""}</div>
            <div style={{ display: "flex", opacity: 0.7 }}>{w ? `${w.sponsorName} · ${w.entries} entries · on Stellar testnet` : ""}</div>
          </div>
          <div style={{ display: "flex", opacity: 0.7 }}>loncaapp.live</div>
        </div>
      </div>
    ),
    { ...size, fonts },
  );
}
