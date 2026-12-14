/**
 * Uploads the Lonca Wasm and deploys an instance on testnet.
 *   npm run deploy            judging window 7 days  -> LONCA_CONTRACT_ID
 *   npm run deploy -- --demo  judging window 2 minutes -> LONCA_DEMO_CONTRACT_ID
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { BASE_FEE, contract, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
process.loadEnvFile(".env.local");
const { platform, soroban, submitAndWait } = await import("../src/lib/server/platform");
const { NETWORK, RPC_URL, TW_ESCROW_WASM, TW_FEE_ADDRESS, USDC_SAC, USDC_UNIT } = await import("../src/lib/server/lonca");
const { REFLECTOR_FX } = await import("../src/lib/server/reflector");

const demo = process.argv.includes("--demo");
const wasm = readFileSync("contracts/lonca/target/wasm32v1-none/release/lonca.wasm");
const wasmHash = createHash("sha256").update(wasm).digest("hex");
const kp = platform();
const server = soroban();

console.log("uploading", wasmHash);
const acct = await server.getAccount(kp.publicKey());
const upload = new TransactionBuilder(acct, { fee: BASE_FEE, networkPassphrase: NETWORK })
  .addOperation(Operation.uploadContractWasm({ wasm }))
  .setTimeout(60)
  .build();
const prepared = await server.prepareTransaction(upload);
prepared.sign(kp);
await submitAndWait(prepared);

const config = {
  admin: kp.publicKey(),
  token: USDC_SAC,
  tw_wasm: Buffer.from(TW_ESCROW_WASM, "hex"),
  tw_fee: TW_FEE_ADDRESS,
  treasury: kp.publicKey(),
  bond: USDC_UNIT,
  judge_window: BigInt(demo ? 120 : 7 * 86_400),
  // Lonca's platform key rules on appeals on testnet; a production deploy names a neutral arbiter.
  arbiter: process.env.ARBITER_ACCOUNT ?? kp.publicKey(),
  oracle: REFLECTOR_FX,
  max_price_age: 1800n,
};
const tx = await contract.Client.deploy({ config }, {
  wasmHash, networkPassphrase: NETWORK, rpcUrl: RPC_URL,
  publicKey: kp.publicKey(), ...contract.basicNodeSigner(kp, NETWORK),
});
const { result } = await tx.signAndSend();
const id = (result as contract.Client).options.contractId;
console.log(demo ? "demo instance" : "instance", id);

const key = demo ? "LONCA_DEMO_CONTRACT_ID" : "LONCA_CONTRACT_ID";
const env = readFileSync(".env.local", "utf8");
const line = `${key}=${id}`;
const re = new RegExp(`^${key}=.*$`, "m");
writeFileSync(".env.local", re.test(env) ? env.replace(re, line) : env.trimEnd() + `\n${line}\n`, { mode: 0o600 });
console.log(`https://stellar.expert/explorer/testnet/contract/${id}`);
