"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Lang } from "@/lib/i18n";
import { makeFormat, makeT } from "@/lib/t";

const Ctx = createContext<Lang>("en");

/** Hands the visitor's language (read from the cookie by the layout) to client components. */
export function LangProvider({ lang, children }: { lang: Lang; children: ReactNode }) {
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

/** Translator and formatters for a client component: `const { t, f } = useT();` */
export function useT() {
  const lang = useContext(Ctx);
  return useMemo(() => ({ lang, t: makeT(lang), f: makeFormat(lang) }), [lang]);
}
