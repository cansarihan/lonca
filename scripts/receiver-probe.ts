/** Probe: can a Trustless Work multi-release milestone receiver be a contract (C…) address? */
import { Keypair, Networks, rpc, Contract, Address, scValToNative, TransactionBuilder, BASE_FEE, Account } from "@stellar/stellar-sdk";
process.loadEnvFile(".env.local");
const { TW } = await import("../src/lib/server/tw");
const { friendbot, trustAndBuyUsdc, usdcBalance, signXdr, USDC } = await import("../src/lib/server/testnet");

const sac = USDC.contractId(Networks.TESTNET); // stand-in contract receiver
const host = Keypair.random();
await friendbot(host.publicKey());
await trustAndBuyUsdc(host, "2");
console.log("host USDC", await usdcBalance(host.publicKey()));

const server = new rpc.Server(process.env.STELLAR_RPC_URL ?? "https://soroban-testnet.stellar.org");
async function sacBalance(of: string) {
  const tx = new TransactionBuilder(new Account(host.publicKey(), "0"), { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(new Contract(sac).call("balance", new Address(of).toScVal())).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  return rpc.Api.isSimulationSuccess(sim) ? Number(scValToNative(sim.result!.retval)) / 1e7 : NaN;
}

const send = async (xdr: string) => TW.send(signXdr(xdr, host));
const p = host.publicKey();
const d = await TW.deployMultiRelease({
  signer: p, engagementId: `probe-${Date.now()}`, title: "receiver probe", description: "contract receiver",
  roles: { approver: p, serviceProvider: p, platformAddress: p, releaseSigner: p, disputeResolver: p },
  platformFee: 0, milestones: [{ description: "1st prize", amount: 1, receiver: sac }],
  trustline: { symbol: "USDC", address: USDC.getIssuer() },
});
const s = await send(d.unsignedTransaction);
const id = s.contractId ?? d.contractId!;
console.log("deploy", s.status, id);
console.log("fund", (await send((await TW.fund(id, p, 1)).unsignedTransaction)).status);
console.log("done", (await send((await TW.markDone(id, 0, p, "winner picked")).unsignedTransaction)).status);
console.log("approve", (await send((await TW.approve(id, 0, p)).unsignedTransaction)).status);
const before = await sacBalance(sac);
console.log("release", (await send((await TW.release(id, 0, p)).unsignedTransaction)).status);
console.log(`contract receiver balance ${before} → ${await sacBalance(sac)}`);
console.log(`https://stellar.expert/explorer/testnet/contract/${id}`);
