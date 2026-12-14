/** Trustless Work REST client (testnet). Server only: holds the API key. */
const base = () => process.env.TW_BASE_URL ?? "https://dev.api.trustlesswork.com";

async function tw<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const key = process.env.TW_API_KEY;
  if (!key) throw new Error("TW_API_KEY is not set");
  const res = await fetch(base() + path, {
    method,
    headers: { "Content-Type": "application/json", "x-api-key": key },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Trustless Work ${method} ${path} → ${res.status}: ${text.slice(0, 400)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

export type UnsignedTx = { status: string; unsignedTransaction: string; contractId?: string };

export type Milestone = { description: string; amount: number; receiver: string };

export type DeployInput = {
  signer: string;
  engagementId: string;
  title: string;
  description: string;
  roles: {
    approver: string;
    serviceProvider: string;
    platformAddress: string;
    releaseSigner: string;
    disputeResolver: string;
  };
  platformFee: number;
  milestones: Milestone[];
  trustline: { symbol: string; address: string };
};

export const TW = {
  deployMultiRelease: (input: DeployInput) => tw<UnsignedTx>("POST", "/deployer/multi-release", input),
  fund: (contractId: string, signer: string, amount: number) =>
    tw<UnsignedTx>("POST", "/escrow/multi-release/fund-escrow", { contractId, signer, amount }),
  markDone: (contractId: string, milestoneIndex: number, serviceProvider: string, evidence: string) =>
    tw<UnsignedTx>("POST", "/escrow/multi-release/change-milestone-status", {
      contractId, milestoneIndex: String(milestoneIndex), newStatus: "Completed", newEvidence: evidence, serviceProvider,
    }),
  approve: (contractId: string, milestoneIndex: number, approver: string) =>
    tw<UnsignedTx>("POST", "/escrow/multi-release/approve-milestone", { contractId, milestoneIndex: String(milestoneIndex), approver }),
  release: (contractId: string, milestoneIndex: number, releaseSigner: string) =>
    tw<UnsignedTx>("POST", "/escrow/multi-release/release-milestone-funds", { contractId, milestoneIndex: String(milestoneIndex), releaseSigner }),
  send: (signedXdr: string) =>
    tw<{ status: string; message?: string; contractId?: string; escrow?: unknown }>("POST", "/helper/send-transaction", { signedXdr }),
  get: (contractId: string) =>
    tw<unknown[]>("GET", `/helper/get-escrow-by-contract-ids?contractIds=${encodeURIComponent(contractId)}&validateOnChain=true`),
};
