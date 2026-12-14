import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { JetBrains_Mono, Urbanist } from "next/font/google";
import "./globals.css";
import { WalletProvider } from "@/components/wallet";

const sans = Urbanist({ subsets: ["latin", "latin-ext"], variable: "--f-sans" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--f-mono" });

const DESCRIPTION =
  "Bounties on Stellar for builders and AI agents. Prizes are locked in a Trustless Work escrow before anyone submits, and paid out by the contract.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3100"),
  title: { default: "Lonca — bounties with the prize already locked", template: "%s · Lonca" },
  description: DESCRIPTION,
  icons: { icon: [{ url: "/brand/favicon.svg", type: "image/svg+xml" }, { url: "/favicon.ico" }], apple: "/icon-192.png" },
  openGraph: { title: "Lonca", description: DESCRIPTION, type: "website", images: ["/brand/lockup-on-ink-1040.png"] },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#fafaf8" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply a stored dark-theme choice before the first paint, so the page never flashes light. */}
        <script dangerouslySetInnerHTML={{ __html: `try{if(localStorage.getItem("lonca:theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}` }} />
      </head>
      <body>
        <WalletProvider>{children}</WalletProvider>
      </body>
    </html>
  );
}
