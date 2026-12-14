import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { loadWin, placeLabel } from "@/lib/server/win";
import { short, usd } from "@/lib/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A win on Lonca";

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 110"><path d="M12 64 C12 22 70 22 70 56" fill="none" stroke="#121110" stroke-width="13" stroke-linecap="round"/><path d="M40 54 C40 88 98 88 98 46" fill="none" stroke="#121110" stroke-width="13" stroke-linecap="round" stroke-opacity=".5"/></svg>`;

/** The card a win link unfurls into: who won, what place, how much the contract paid. */
export default async function Image({ params }: { params: Promise<{ id: string; address: string }> }) {
  const { id, address } = await params;
  const w = await loadWin(Number(id), address);
  const font = (n: number) => readFile(join(process.cwd(), `src/assets/urbanist-${n}.ttf`));
  const [bold, semi] = await Promise.all([font(800), font(600)]);
  const who = w?.name ?? (w ? short(w.address) : "");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffb547", padding: 64, fontFamily: "Urbanist", fontWeight: 600, color: "#121110" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 36, fontWeight: 800 }}>
            <img src={`data:image/svg+xml;utf8,${encodeURIComponent(MARK)}`} width={54} height={54} alt="" />
            lonca
          </div>
          <div style={{ display: "flex", fontSize: 24, fontWeight: 700, background: "#121110", color: "#ffb547", padding: "10px 20px", borderRadius: 999 }}>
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
    { ...size, fonts: [{ name: "Urbanist", data: bold, weight: 800 }, { name: "Urbanist", data: semi, weight: 600 }] },
  );
}
