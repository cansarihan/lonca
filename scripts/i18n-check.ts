/**
 * Lists interface strings passed to t(...) that have no Turkish or Spanish entry, and table
 * entries nobody uses. Warns only; run with --strict to fail on missing entries.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { TABLES } from "../src/lib/i18n/index";

const files: string[] = [];
(function walk(d: string) {
  for (const f of readdirSync(d)) {
    const p = path.join(d, f);
    if (statSync(p).isDirectory()) { if (!p.endsWith(`${path.sep}i18n`)) walk(p); }
    else if (/\.tsx?$/.test(f) && p !== path.join("src", "lib", "t.ts")) files.push(p);
  }
})("src");

const used = new Map<string, string>();
const call = /(?<![\w.])t\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|`([^`$]*)`)/g;
for (const f of files) {
  const src = readFileSync(f, "utf8");
  for (const m of src.matchAll(call)) {
    const key = JSON.parse(`"${(m[1] ?? m[2] ?? m[3]).replace(/\\'/g, "'").replace(/"/g, '\\"').replace(/\\\\"/g, '\\"')}"`);
    if (!used.has(key)) used.set(key, f);
  }
}
let missing = 0;
for (const lang of ["tr", "es"] as const) {
  const gaps = [...used].filter(([k]) => !(k in TABLES[lang]));
  missing += gaps.length;
  for (const [k, f] of gaps) console.warn(`i18n: no ${lang} for "${k}" (${f})`);
}
const unused = Object.keys(TABLES.tr).filter((k) => !used.has(k));
console.log(`i18n: ${used.size} strings, ${missing} missing translations, ${unused.length} unused table entries`);
if (process.argv.includes("--strict") && missing) process.exit(1);
