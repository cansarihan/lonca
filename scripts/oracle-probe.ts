export {};
process.loadEnvFile(".env.local");
const { loadRates } = await import("../src/lib/server/rates");
const r = await loadRates();
console.table(r.rows.map((x) => ({ ...x, spreadPct: x.oracle && x.payout ? +((1 - x.payout / x.oracle) * 100).toFixed(2) : null })));
console.log("gold USD/g", r.goldUsdPerGram?.toFixed(2), "errors", r.errors);
