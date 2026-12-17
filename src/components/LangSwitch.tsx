"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { LANGS, type Lang } from "@/lib/i18n";
import { useT } from "./LangProvider";

const CODES = Object.keys(LANGS) as Lang[];

/**
 * Picks the language for the landing page and the menu; remembered for a year.
 * A pill button with the current code opens a listbox (arrows move, Enter/Space pick, Esc closes).
 */
export function LangSwitch({ current, className }: { current: Lang; className?: string }) {
  const router = useRouter();
  const { t } = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(Math.max(0, CODES.indexOf(current)));
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!open) return;
    list.current?.focus();
    const away = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  function show(at = CODES.indexOf(current)) { setActive(Math.max(0, at)); setOpen(true); }
  function close(focus = true) { setOpen(false); if (focus) button.current?.focus(); }
  function pick(l: Lang) {
    close();
    if (l === current) return;
    document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax`;
    router.refresh();
  }
  function onButtonKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); show(e.key === "ArrowUp" ? CODES.length - 1 : undefined); }
  }
  function onListKey(e: React.KeyboardEvent) {
    const n = CODES.length;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => (a + 1) % n); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => (a - 1 + n) % n); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(n - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(CODES[active]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "Tab") close(false);
  }

  return (
    <div ref={root} className={`lang-switch${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}>
      <button ref={button} type="button" className="lang-btn" aria-haspopup="listbox" aria-expanded={open} aria-controls={`${id}-list`}
        aria-label={t("Language: {name}", { name: LANGS[current] })} onClick={() => (open ? close() : show())} onKeyDown={onButtonKey}>
        <span>{current.toUpperCase()}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {open && (
        <ul ref={list} id={`${id}-list`} role="listbox" tabIndex={-1} className="lang-menu" aria-label={t("Language")}
          aria-activedescendant={`${id}-${CODES[active]}`} onKeyDown={onListKey}>
          {CODES.map((l, n) => (
            <li key={l} id={`${id}-${l}`} role="option" lang={l} aria-selected={l === current} className={n === active ? "is-active" : undefined}
              onPointerEnter={() => setActive(n)} onClick={() => pick(l)}>
              <span>{LANGS[l]}</span><small aria-hidden>{l.toUpperCase()}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
