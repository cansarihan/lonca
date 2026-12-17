/**
 * Interface text in English, Turkish and Spanish. Every string is written in English at the
 * call site, `t("Post a bounty")`, and looked up in the Turkish and Spanish tables keyed by that
 * English text. A missing entry falls back to English; `npm run check:i18n` lists them.
 * Placeholders: `t("{n} days left", { n })`. Never pass user-written text through `t`.
 */
import type { Lang } from "./i18n";
import { TABLES } from "./i18n/index";

export type Vars = Record<string, string | number>;
export type T = (key: string, vars?: Vars) => string;
export const LOCALE: Record<Lang, string> = { en: "en-US", tr: "tr-TR", es: "es-ES" };

export function makeT(lang: Lang): T {
  const table = lang === "en" ? null : TABLES[lang];
  return (key, vars) => {
    const s = table?.[key] ?? key;
    return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
  };
}

/** Number, money and time formatting in the visitor's language. */
export function makeFormat(lang: Lang) {
  const loc = LOCALE[lang];
  const nf = (min: number, max: number) => new Intl.NumberFormat(loc, { minimumFractionDigits: min, maximumFractionDigits: max });
  const rtf = new Intl.RelativeTimeFormat(loc, { numeric: "always", style: "short" });
  return {
    /** USDC and other token amounts: whole numbers bare, otherwise exactly two decimals. */
    usd(n: number) {
      const r = Math.round(n * 100) / 100;
      return Number.isInteger(r) ? nf(0, 0).format(r) : nf(2, 2).format(r);
    },
    /** The exact amount, for a tooltip when `usd` rounded it. */
    exact(n: number) {
      return Math.round(n * 100) / 100 === n ? undefined : nf(0, 7).format(n);
    },
    /** Local-currency amounts: no decimals, grouped. */
    fiat(n: number, cur: string) {
      return `${nf(0, 0).format(n)} ${cur}`;
    },
    /** Short form for tight spaces: 27,550 → 27.6K / 27,6 B. */
    compact(n: number) {
      return new Intl.NumberFormat(loc, { notation: "compact", maximumFractionDigits: 1 }).format(n);
    },
    num(n: number) {
      return nf(0, 2).format(n);
    },
    /** "in 6 days", "15 min. ago", in the visitor's language. */
    relative(unix: number, now = Date.now() / 1000) {
      const d = unix - now;
      const a = Math.abs(d);
      return a < 3600 ? rtf.format(Math.round(d / 60) || (d < 0 ? -1 : 1), "minute")
        : a < 86_400 ? rtf.format(Math.round(d / 3600), "hour")
        : rtf.format(Math.round(d / 86_400), "day");
    },
    date(unix: number, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) {
      return new Intl.DateTimeFormat(loc, opts).format(new Date(unix * 1000));
    },
  };
}
export type Format = ReturnType<typeof makeFormat>;
