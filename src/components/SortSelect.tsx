"use client";
import { useT } from "./LangProvider";
/** Sort menu that applies as soon as it changes; Enter in the search box submits the same form. */
export function SortSelect({ value, options }: { value: string; options: Record<string, string> }) {
  const { t } = useT();
  return (
    <label className="sort">
      <span>{t("Sort")}</span>
      <select name="sort" defaultValue={value} aria-label={t("Sort by")} onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
}
