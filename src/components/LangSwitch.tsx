"use client";
import { useRouter } from "next/navigation";
import { LANGS, type Lang } from "@/lib/i18n";
import { useT } from "./LangProvider";

/** Picks the language for the landing page and the menu; remembered for a year. */
export function LangSwitch({ current, className }: { current: Lang; className?: string }) {
  const router = useRouter();
  const { t } = useT();
  return (
    <label className={`lang-switch${className ? ` ${className}` : ""}`}>
      <span className="sr">{t("Language")}</span>
      <select value={current} onChange={(e) => { document.cookie = `lang=${e.target.value}; path=/; max-age=31536000; samesite=lax`; router.refresh(); }}>
        {(Object.keys(LANGS) as Lang[]).map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
      </select>
    </label>
  );
}
