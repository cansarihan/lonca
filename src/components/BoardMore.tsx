"use client";
import { useRef, useState, type ReactNode } from "react";
import { useT } from "./LangProvider";

/** The first `first` work orders, then a button that shows the rest (and hides them again). */
export function BoardMore({ rows, first = 12 }: { rows: ReactNode[]; first?: number }) {
  const { t } = useT();
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const rest = rows.length - first;
  function toggle() {
    const next = !all;
    setAll(next);
    // Opening moves focus to the first newly shown order, so keyboard users land on it.
    if (next) requestAnimationFrame(() => list.current?.querySelectorAll<HTMLAnchorElement>(":scope > li > a")[first]?.focus());
  }
  return (
    <>
      <ul className="orders" id="board-orders" ref={list}>{all || rest <= 0 ? rows : rows.slice(0, first)}</ul>
      {rest > 0 && (
        <div className="board-more">
          <button type="button" className="pill-ghost" aria-expanded={all} aria-controls="board-orders" onClick={toggle}>
            {all ? t("Show fewer") : t("Show {n} more", { n: rest })}
          </button>
        </div>
      )}
    </>
  );
}
