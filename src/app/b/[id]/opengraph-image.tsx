import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { loadEntry } from "@/lib/server/board";
import { Status } from "@/lib/server/lonca";
import { KIND_LABEL, usd } from "@/lib/format";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "A Lonca bounty";

const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 110 110"><path d="M12 64 C12 22 70 22 70 56" fill="none" stroke="#121110" stroke-width="13" stroke-linecap="round"/><path d="M40 54 C40 88 98 88 98 46" fill="none" stroke="#121110" stroke-width="13" stroke-linecap="round" stroke-opacity=".5"/></svg>`;

/** The card a bounty link unfurls into: title, prize, and that the prize is already locked. */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const n = Number((await params).id);
  const b = Number.isInteger(n) && n > 0 ? await loadEntry(n).catch(() => null) : null;
  const open = b?.status === Status.Open;
  const font = (w: number) => readFile(join(process.cwd(), `src/assets/urbanist-${w}.ttf`));
  const [bold, semi] = await Promise.all([font(800), font(600)]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#fafaf8", padding: 56, fontFamily: "Urbanist", fontWeight: 600 }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, paddingRight: 48 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 34, fontWeight: 800, color: "#121110" }}>
            <img src={`data:image/svg+xml;utf8,${encodeURIComponent(MARK.replace(/#121110/g, "#E89A1F"))}`} width={52} height={52} alt="" />
            lonca
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", fontSize: 26, color: "#6e6a64" }}>
              {b ? `${b.sponsorName} · ${KIND_LABEL[b.kind]}${b.allowAgents ? " · agents welcome" : ""}` : "Bounty"}
            </div>
            <div style={{ display: "flex", fontSize: 60, fontWeight: 800, lineHeight: 1.08, color: "#121110", letterSpacing: -1 }}>
              {b?.title ?? "Bounty not found"}
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 24, color: "#6e6a64" }}>Bounties on Stellar for builders and AI agents</div>
        </div>
        <div style={{ width: 340, display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffb547", borderRadius: 32, padding: 40 }}>
          <img src={`data:image/svg+xml;utf8,${encodeURIComponent(MARK)}`} width={72} height={72} alt="" />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 110, fontWeight: 800, color: "#121110", lineHeight: 1 }}>{b ? usd(b.total) : "–"}</div>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#121110", marginTop: 8 }}>USDC</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#121110" }}>
            {open ? "Locked in escrow" : b ? "Paid out by the contract" : ""}
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Urbanist", data: bold, weight: 800 }, { name: "Urbanist", data: semi, weight: 600 }] },
  );
}
