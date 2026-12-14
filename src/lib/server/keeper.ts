/**
 * Pays out closed bounties. `award` and `settle` only record who is owed what; each entry is
 * then paid by `claim`, which anyone may call and which can only send money to the entrant,
 * their team or the treasury. The keeper is its own account so its transactions never race
 * the platform's sequence number.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";
import { Status, call, read } from "./lonca";
import type { Bounty, Submission } from "./lonca";
import { friendbot } from "./testnet";

const FILE = "data/keeper.key";
let kp: Promise<Keypair> | null = null;

function keeper(): Promise<Keypair> {
  return (kp ??= (async () => {
    if (existsSync(FILE)) return Keypair.fromSecret(readFileSync(FILE, "utf8").trim());
    const k = Keypair.random();
    await friendbot(k.publicKey());
    writeFileSync(FILE, k.secret(), { mode: 0o600 });
    return k;
  })());
}

// One claim at a time keeps the keeper's sequence numbers in order.
let queue: Promise<unknown> = Promise.resolve();

/** Pay every entry of a closed bounty that hasn't been paid yet. Winners go first. */
export function claimAll(id: number, opts: { winnersOnly?: boolean } = {}): Promise<number> {
  const run = queue.then(async () => {
    const b = await read<Bounty>("bounty", { id: BigInt(id) });
    if (!b || b.status === Status.Open) return 0;
    const owed: { who: string; first: boolean }[] = [];
    for (const who of b.submitters) {
      const s = await read<Submission | undefined>("submission", { id: BigInt(id), submitter: who });
      if (s && !s.claimed && (!opts.winnersOnly || s.prize > 0n)) owed.push({ who, first: s.prize > 0n });
    }
    owed.sort((a, b) => Number(b.first) - Number(a.first));
    const k = await keeper();
    let paid = 0;
    for (const { who } of owed) {
      try {
        await call(k, "claim", { id: BigInt(id), submitter: who });
        paid++;
      } catch (e) {
        console.error(`claim #${id} ${who.slice(0, 6)}:`, String(e).slice(0, 200));
      }
    }
    return paid;
  });
  queue = run.catch(() => undefined);
  return run;
}
