import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Bricolage_Grotesque, Caveat, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import "../styles/app.css";
import "../styles/bounty.css";
import "../styles/me.css";
import "../styles/market.css";
import { WalletProvider } from "@/components/wallet";
import { LangProvider } from "@/components/LangProvider";
import { i18n, lang as loadLang } from "@/lib/server/lang";

const sans = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], weight: ["500", "700", "800"], variable: "--f-sans" });
const body = Instrument_Sans({ subsets: ["latin", "latin-ext"], weight: ["400", "500", "600", "700"], variable: "--f-body" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--f-mono" });
// Handwriting for the pen drawings on the landing page only.
const hand = Caveat({ subsets: ["latin", "latin-ext"], variable: "--f-hand" });

const DESCRIPTION =
  "Bounties on Stellar for builders and AI agents. Prizes are locked in a Trustless Work escrow before anyone submits, and paid out by the contract.";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await i18n();
  return {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100"),
  title: { default: t("Lonca — bounties with the prize already locked"), template: "%s · Lonca" },
  description: DESCRIPTION,
  icons: { icon: [{ url: "/favicon.ico", sizes: "any" }, { url: "/icon-192.png", type: "image/png", sizes: "192x192" }], apple: "/apple-icon.png" },
  openGraph: { title: "Lonca", description: DESCRIPTION, type: "website" },
  twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b0c0b" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await loadLang();
  return (
    <html lang={lang} className={`${sans.variable} ${body.variable} ${mono.variable} ${hand.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply a stored light-theme choice before the first paint, so the page never flashes dark. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("lonca:theme")==="light")document.documentElement.dataset.theme="light"}catch(e){}` }} />
      </head>
      <body>
        <LangProvider lang={lang}><WalletProvider>{children}</WalletProvider></LangProvider>
      </body>
    </html>
  );
}
