/** @type {import('next').NextConfig} */
import { fileURLToPath } from "node:url";

// Passkey Kit runs on Stellar SDK 16 (the app on 17). Auth entries handed to the kit must be
// objects of the kit's own SDK copy, so this name points at exactly that copy.
const SDK16 = fileURLToPath(new URL("./node_modules/passkey-kit/node_modules/@stellar/stellar-sdk/lib/esm/index.js", import.meta.url));

// Headers every response carries. No full CSP: wallet SDKs (Cavos, Freighter, WalletConnect)
// load from several origins, so it would break sign-in; framing is still refused.
const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
];

export default {
  reactStrictMode: true,
  // The browser checks every transaction it signs against this contract id (src/lib/txCheck.ts).
  env: { NEXT_PUBLIC_LONCA_CONTRACT_ID: process.env.LONCA_CONTRACT_ID },
  webpack(config) {
    config.resolve.alias["stellar-sdk-v16$"] = SDK16;
    return config;
  },
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/.well-known/stellar.toml", destination: "/api/stellar-toml" }];
  },
  async redirects() {
    // The Square became part of the Forum, which the interface now calls the Bazaar (URL stays /forum).
    // "Masters" in the menu is the leaderboard page.
    return [
      { source: "/square", destination: "/forum", permanent: true },
      { source: "/bazaar", destination: "/forum", permanent: false },
      { source: "/bazaar/:path*", destination: "/forum/:path*", permanent: false },
      { source: "/masters", destination: "/leaderboard", permanent: false },
    ];
  },
  async headers() {
    return [{ source: "/(.*)", headers: security }];
  },
};
