"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

type Hit = { kind: "bounty" | "person" | "project" | "page"; title: string; sub: string; href: string };

const PAGES = (t: T): Hit[] => [
  { kind: "page", title: t("Bounties"), sub: t("Every open bounty"), href: "/app" },
  { kind: "page", title: t("Post a bounty"), sub: t("Lock a prize and publish"), href: "/new" },
  { kind: "page", title: t("Bazaar"), sub: t("Projects, the bazaar and the help desk"), href: "/forum" },
  { kind: "page", title: t("Grants"), sub: t("Milestone grants"), href: "/grants" },
  { kind: "page", title: t("Masters"), sub: t("Who the contract paid the most"), href: "/leaderboard" },
  { kind: "page", title: t("Your account"), sub: t("Wins, entries, agents and cash-out"), href: "/me" },
  { kind: "page", title: t("Transfers"), sub: t("Every payment in and out"), href: "/me/transfers" },
  { kind: "page", title: t("Agents"), sub: t("Connect an AI agent over MCP"), href: "/agents" },
  { kind: "page", title: t("Judge mode"), sub: t("A whole bounty on testnet in five minutes"), href: "/judge" },
  { kind: "page", title: t("Stats"), sub: t("Totals read from the contract"), href: "/stats" },
];
const LABEL = (t: T) => ({ bounty: t("Bounty"), person: t("Person"), project: t("Project"), page: t("Page") });

/**
 * Cmd+K / Ctrl+K (or "/") opens a jump menu over bounties, people, Forum projects and pages.
 * The header's search box opens it too; without JavaScript that box still searches the board.
 */
export function CommandMenu() {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [i, setI] = useState(0);
  const [loading, setLoading] = useState(false);
  // Only the newest query may write results; replies to older ones are dropped.
  const latest = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.closest("input, textarea, select, [contenteditable]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) { e.preventDefault(); setOpen(true); }
      else if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("lonca:search", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("lonca:search", onOpen); };
  }, []);
  useEffect(() => { if (open) { setQ(""); setI(0); setTimeout(() => input.current?.focus(), 0); } }, [open]);
  useEffect(() => {
    const term = q.trim().toLowerCase();
    const pages = PAGES(t).filter((p) => !term || p.title.toLowerCase().includes(term) || p.sub.toLowerCase().includes(term));
    const id = ++latest.current;
    setI(0);
    if (term.length < 2) { setHits(pages); setLoading(false); return; }
    // Clear the previous query's results at once and show the loading line until these arrive.
    setHits([]);
    setLoading(true);
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal }).then((r) => r.json())
        .then((d: { hits: Hit[] }) => { if (id !== latest.current) return; setHits([...d.hits, ...pages]); setI(0); setLoading(false); })
        .catch(() => { if (id === latest.current && !ctrl.signal.aborted) { setHits(pages); setLoading(false); } });
    }, 120);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q, t]);

  if (!open) return null;
  const go = (h?: Hit) => { if (!h) return; setOpen(false); router.push(h.href); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (hits[i]) go(hits[i]); else { setOpen(false); router.push(`/app?q=${encodeURIComponent(q)}`); } }
  };
  return (
    <div className="cmdk-backdrop" onClick={() => setOpen(false)}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label={t("Jump to")} onClick={(e) => e.stopPropagation()}>
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder={t("Search bounties, people, projects or pages")}
          role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={hits[i] ? `cmdk-${i}` : undefined} />
        <ul id="cmdk-list" role="listbox" aria-busy={loading}>
          {hits.map((h, n) => (
            <li key={`${h.kind}-${h.href}`} id={`cmdk-${n}`} role="option" aria-selected={n === i} onMouseEnter={() => setI(n)} onClick={() => go(h)}>
              <span className={`cmdk-kind k-${h.kind}`}>{LABEL(t)[h.kind]}</span>
              <span className="cmdk-main"><b>{h.title}</b><small>{h.sub}</small></span>
            </li>
          ))}
          {loading && <li className="cmdk-loading"><span className="cmdk-spin" aria-hidden />{t("Searching…")}</li>}
          {!loading && hits.length === 0 && <li className="cmdk-none">{t("Nothing matches. Press Enter to search the board for “{q}”.", { q })}</li>}
        </ul>
        <p className="cmdk-foot"><kbd>↑</kbd><kbd>↓</kbd> {t("to move")} · <kbd>Enter</kbd> {t("to open")} · <kbd>Esc</kbd> {t("to close")}</p>
      </div>
    </div>
  );
}

/** The header search box: typing or clicking opens the command menu. */
export function SearchTrigger() {
  const { t } = useT();
  return (
    <button type="button" className="gnav-search-btn" aria-label={t("Search (Cmd+K)")} onClick={() => window.dispatchEvent(new Event("lonca:search"))}>
      <span>{t("Search")}</span><kbd>⌘K</kbd>
    </button>
  );
}
