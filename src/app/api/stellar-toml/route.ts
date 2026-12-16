import { siteOrigin } from "@/lib/server/public";
import { Keypair } from "@stellar/stellar-sdk";

/**
 * Lonca's own stellar.toml (SEP-1), served at /.well-known/stellar.toml. It vouches
 * for the account Lonca posts its own bounties from, and names the fee sponsor.
 */
export async function GET(req: Request) {
  const origin = siteOrigin(req);
  const accounts = [process.env.LONCA_SPONSOR_ACCOUNT, process.env.PLATFORM_SECRET && Keypair.fromSecret(process.env.PLATFORM_SECRET).publicKey()]
    .filter((a): a is string => Boolean(a));
  const toml = `VERSION="2.7.0"
NETWORK_PASSPHRASE="Test SDF Network ; September 2015"
ACCOUNTS=[
${accounts.map((a) => `  "${a}",`).join("\n")}
]

[DOCUMENTATION]
ORG_NAME="Lonca"
ORG_URL="${origin}"
ORG_LOGO="${origin}/brand/logo-mascot-512.png"
ORG_DESCRIPTION="Bounties on Stellar. The prize is locked in escrow before anyone starts."
ORG_GITHUB="cansarihan/lonca"
`;
  return new Response(toml, { headers: { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=300" } });
}
