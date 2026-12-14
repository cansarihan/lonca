/**
 * One-time: create the platform account on testnet, give it XLM and a USDC float,
 * and write PLATFORM_SECRET into .env.local. Safe to re-run: tops up the float.
 */
import { readFileSync, appendFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
process.loadEnvFile(".env.local");
const { friendbot, trustAndBuyUsdc, usdcBalance } = await import("../src/lib/server/testnet");

let secret = process.env.PLATFORM_SECRET;
if (!secret) {
  secret = Keypair.random().secret();
  appendFileSync(".env.local", `\n# Platform account (testnet) — deploys escrows, pays member fees, drips test USDC\nPLATFORM_SECRET=${secret}\n`);
  console.log("new platform key written to .env.local");
}
const kp = Keypair.fromSecret(secret);
await friendbot(kp.publicKey());
const target = Number(process.env.FLOAT ?? 300);
const have = await usdcBalance(kp.publicKey()).catch(() => 0);
if (have < target) await trustAndBuyUsdc(kp, (target - have).toFixed(2));
console.log("platform", kp.publicKey(), "USDC", await usdcBalance(kp.publicKey()));
void readFileSync;
