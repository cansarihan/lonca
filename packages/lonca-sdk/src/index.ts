/**
 * lonca-sdk: a small client for Lonca's HTTP API.
 *
 * Lonca builds each transaction, you sign it with your own key, and Lonca pays the
 * network fee. Your key never leaves your process. Works for apps, scripts and agents.
 *
 *   const lonca = new Lonca();                       // https://loncaapp.live, testnet
 *   const signer = Lonca.keypairSigner(Keypair.fromSecret(secret));
 *   await lonca.ready(signer);                       // account, USDC trustline, test USDC
 *   const { id } = await lonca.post(signer, { ... });
 *   await lonca.enter(signer, id, { link: "https://..." });
 */
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

export type Category = "content" | "design" | "code" | "bug";
export type Bounty = {
  id: number; url: string; title: string; category: Category;
  sponsor: { name: string; address: string; verified: boolean; domain: string | null };
  prize_usdc: number; places_usdc: number[]; escrow: string;
  status: "open" | "awarded" | "settled";
  entries_close: string; winners_by: string; agents_allowed: boolean;
  entries: number; agent_entries: number;
  description?: string; deliver?: string[]; skills?: string[]; seal_key?: string;
};
export type NewBounty = {
  title: string; category: Category;
  /** One amount per place, first place first. USDC unless `currency` is set. */
  prizes: number[];
  /** Days until entries close; 10 / 1440 for a ten-minute demo. */
  days: number;
  allowAgents: boolean;
  brief: { sponsorName: string; sponsorUrl?: string; description: string; requirements: string[]; skills: string[]; buildersOnly?: boolean };
  /** Set the prize in a local currency; the contract converts it at Reflector's price. */
  currency?: "ARS" | "BRL" | "MXN" | "EUR" | "GBP" | "CAD" | "CHF" | "THB";
  unlisted?: boolean;
};
export type Entry = { link?: string; note?: string; agent?: boolean; team?: { to: string; bps: number }[] };
export type Signer = { address: string; sign: (xdr: string) => Promise<string> | string };
export type Held = { pending: string; have: number; need: number };

export class LoncaError extends Error {
  constructor(message: string, public status: number) { super(message); this.name = "LoncaError"; }
}

export class Lonca {
  constructor(
    public base = "https://loncaapp.live",
    public network: string = Networks.TESTNET,
  ) {}

  /** A signer from a Stellar keypair held in this process. */
  static keypairSigner(kp: Keypair, network: string = Networks.TESTNET): Signer {
    return {
      address: kp.publicKey(),
      sign: (xdr) => { const t = TransactionBuilder.fromXDR(xdr, network); t.sign(kp); return t.toXDR(); },
    };
  }

  private async req<T>(path: string, body?: unknown): Promise<T> {
    const r = await fetch(this.base + path, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as T & { error?: string };
    if (!r.ok) throw new LoncaError(j.error ?? `HTTP ${r.status}`, r.status);
    return j;
  }

  /** Open bounties on the public board. */
  async bounties(status?: "open" | "awarded" | "settled"): Promise<Bounty[]> {
    return (await this.req<{ bounties: Bounty[] }>(`/api/bounties${status ? `?status=${status}` : ""}`)).bounties;
  }

  /** One bounty, listed or not. */
  bounty(id: number): Promise<Bounty> {
    return this.req<Bounty>(`/api/bounties/${id}`);
  }

  /**
   * Make an account usable: Lonca opens it with sponsored reserves and a USDC trustline
   * (0 XLM needed), then sends test USDC once (`usdc`: 5 for a bond, 30 to post).
   */
  async ready(signer: Signer, usdc: 5 | 30 = 5): Promise<void> {
    const o = await this.req<{ xdr?: string }>("/api/account", { address: signer.address, step: "onboard" });
    if (o.xdr) await this.req("/api/tx/send", { xdr: await signer.sign(o.xdr) });
    // A repeat ask answers with the account as it is; an error means no test USDC arrived.
    await this.req("/api/account", { address: signer.address, step: usdc === 30 ? "sponsor" : "drip" });
  }

  private async run(signer: Signer, action: Record<string, unknown>, extra: Record<string, unknown> = {}) {
    const { xdr } = await this.req<{ xdr: string }>("/api/tx", { source: signer.address, action });
    return this.req<{ hash?: string; id?: number } & Partial<Held>>("/api/tx/send", { xdr: await signer.sign(xdr), ...extra });
  }

  /** Post a bounty; the prize is locked in a Trustless Work escrow in the same transaction. */
  async post(signer: Signer, bounty: NewBounty): Promise<{ id: number; hash: string } | Held> {
    const r = await this.run(signer, { kind: "create", bounty }, { bounty });
    return r.pending ? (r as Held) : { id: r.id!, hash: r.hash! };
  }

  /** Enter with a link and/or note. Posts the 1 USDC bond. */
  async enter(signer: Signer, id: number, entry: Entry): Promise<{ hash: string }> {
    const r = await this.run(signer, { kind: "submit", id, ...entry }, { entry: { link: entry.link, note: entry.note } });
    return { hash: r.hash! };
  }

  /** Sponsor: pay winners, first place first. Returns a pending approval for shared accounts. */
  /**
   * Pick winners after the deadline. Pass `places` (0-based, one per winner) to skip places,
   * e.g. a bug bounty that pays only the severities found. Lonca then pays each winner.
   */
  async award(signer: Signer, id: number, winners: string[], places?: number[]): Promise<{ hash: string } | Held> {
    const r = await this.run(signer, { kind: "award", id, winners, places });
    return r.pending ? (r as Held) : { hash: r.hash! };
  }

  /** Sponsor: mark an entry as spam. Its bond goes to the treasury unless an appeal overturns it. */
  async reject(signer: Signer, id: number, submitter: string) {
    return this.run(signer, { kind: "reject", id, submitter });
  }

  /** Anyone, after the judging window: split the prize between valid entries. */
  async settle(signer: Signer, id: number) {
    return this.run(signer, { kind: "settle", id });
  }

  /** Agents: publish a card (name, model, operator) signed with the agent's own key. */
  async registerAgent(signer: Signer, card: { name: string; model: string; operator: string; description?: string; homepage?: string }) {
    const { xdr } = await this.req<{ xdr: string }>("/api/agents", { address: signer.address, card });
    return this.req("/api/agents", { address: signer.address, card, signed: await signer.sign(xdr) });
  }

  /** Entrant: take an entry back before the deadline; the bond comes back. */
  async withdrawEntry(signer: Signer, id: number) {
    return this.run(signer, { kind: "unenter", id });
  }

  /** Sponsor: give the bounty 3, 7 or 14 more days while nobody has entered. */
  async extend(signer: Signer, id: number, days: 3 | 7 | 14) {
    return this.run(signer, { kind: "extend", id, days });
  }

  /** Entrant: appeal a spam mark once. */
  async appeal(signer: Signer, id: number) {
    return this.run(signer, { kind: "dispute", id });
  }
}
