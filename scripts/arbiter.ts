/**
 * The arbiter's desk. Lists open appeals, or rules on one with the arbiter key
 * (the platform key on testnet).
 *   npm run arbiter                         list open appeals
 *   npm run arbiter -- <id> <G...> keep     the spam mark stands
 *   npm run arbiter -- <id> <G...> overturn the entry is restored
 */
process.loadEnvFile(".env.local");
const { call, read } = await import("../src/lib/server/lonca");
const { platform } = await import("../src/lib/server/platform");
type B = { title: string; submitters: string[]; disputes: number; status: number };
type S = { disputed: boolean };

const [id, who, ruling] = process.argv.slice(2);
if (!id) {
  const count = Number(await read<bigint>("count"));
  let open = 0;
  for (let i = 1; i <= count; i++) {
    const b = await read<B>("bounty", { id: BigInt(i) });
    if (!b.disputes || b.status !== 0) continue;
    for (const a of b.submitters) {
      const s = await read<S | undefined>("submission", { id: BigInt(i), submitter: a });
      if (s?.disputed) { open++; console.log(`#${i} ${b.title}\n   ${a}`); }
    }
  }
  console.log(open ? `${open} open appeal${open > 1 ? "s" : ""}.` : "No open appeals.");
} else {
  if (!who || !["keep", "overturn"].includes(ruling)) throw new Error("Usage: npm run arbiter -- <id> <address> keep|overturn");
  const { hash } = await call(platform(), "resolve", { id: BigInt(id), submitter: who, overturn: ruling === "overturn" });
  console.log(`Ruled ${ruling} on #${id} for ${who.slice(0, 6)}… tx ${hash}`);
}
