import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Shared pieces of the share images: the brand fonts, the mascot, and the logo lockup. */
export const INK = "#0b0c0b";
export const GREEN = "#7cff97";

let cache: Promise<{ fonts: { name: string; data: Buffer; weight: 600 | 800 }[]; mascot: string }> | null = null;
export function ogAssets() {
  cache ??= (async () => {
    const file = (p: string) => readFile(join(process.cwd(), p));
    const [bold, semi, png] = await Promise.all([file("src/assets/bricolage-800.ttf"), file("src/assets/bricolage-600.ttf"), file("public/mascot/still.png")]);
    return {
      fonts: [{ name: "Bricolage", data: bold, weight: 800 as const }, { name: "Bricolage", data: semi, weight: 600 as const }],
      mascot: `data:image/png;base64,${png.toString("base64")}`,
    };
  })();
  return cache;
}

/** The mascot on the green tile, then the name. `ink` is the name's colour. */
export function OgLogo({ mascot, ink = INK, size = 56 }: { mascot: string; ink?: string; size?: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: size * 0.66, fontWeight: 800, color: ink, letterSpacing: -1 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", width: size, height: size, borderRadius: size * 0.28, background: GREEN, overflow: "hidden" }}>
        <img src={mascot} width={Math.round(size * 0.5)} height={Math.round(size * 0.78)} alt="" />
      </div>
      Lonca
    </div>
  );
}
