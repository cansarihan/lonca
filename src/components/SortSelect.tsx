"use client";
/** Sort menu that applies as soon as it changes; Enter in the search box submits the same form. */
export function SortSelect({ value, options }: { value: string; options: Record<string, string> }) {
  return (
    <label className="sort">
      <span>Sort</span>
      <select name="sort" defaultValue={value} aria-label="Sort by" onChange={(e) => e.currentTarget.form?.requestSubmit()}>
        {Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    </label>
  );
}
