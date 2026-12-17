"use client";
import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useT } from "./LangProvider";

/**
 * Sort menu that applies as soon as it changes. With JavaScript it navigates in place (the
 * scroll stays and the list dims while loading); without it, the surrounding form submits.
 */
export function SortSelect({ value, options }: { value: string; options: Record<string, string> }) {
  const { t } = useT();
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  function change(next: string) {
    const p = new URLSearchParams(params.toString());
    p.set("sort", next);
    start(() => router.push(`${path}?${p.toString()}#browse`, { scroll: false }));
  }
  return (
    <label className="sort">
      <span>{t("Sort")}</span>
      <select name="sort" defaultValue={value} aria-label={t("Sort by")} onChange={(e) => change(e.currentTarget.value)}>
        {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <span className={pending ? "board-pending is-pending" : "board-pending"} aria-hidden />
    </label>
  );
}
