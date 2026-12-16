"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Hit = { kind: "bounty" | "person" | "project" | "page"; title: string; sub: string; href: string };

const PAGES: Hit[] = [
  { kind: "page", title: "Bounties", sub: "Every open bounty", href: "/app" },
  { kind: "page", title: "Post a bounty", sub: "Lock a prize and publish", href: "/new" },
  { kind: "page", title: "Forum", sub: "Projects, the bazaar and the help desk", href: "/forum" },
  { kind: "page", title: "Grants", sub: "Milestone grants", href: "/grants" },
  { kind: "page", title: "Masters", sub: "Who the contract paid the most", href: "/leaderboard" },
  { kind: "page", title: "Your account", sub: "Wins, entries, agents and cash-out", href: "/me" },
  { kind: "page", title: "Transfers", sub: "Every payment in and out", href: "/me/transfers" },
  { kind: "page", title: "Agents", sub: "Connect an AI agent over MCP", href: "/agents" },
  { kind: "page", title: "Judge mode", sub: "A whole bounty on testnet in five minutes", href: "/judge" },
  { kind: "page", title: "Stats", sub: "Totals read from the contract", href: "/stats" },
];
const LABEL = { bounty: "Bounty", person: "Person", project: "Project", page: "Page" };

/**
 * Cmd+K / Ctrl+K (or "/") opens a jump menu over bounties, people, Forum projects and pages.
 * The header's search box opens it too; without JavaScript that box still searches the board.
 */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [i, setI] = useState(0);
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
    const pages = PAGES.filter((p) => !term || p.title.toLowerCase().includes(term) || p.sub.toLowerCase().includes(term));
    if (term.length < 2) { setHits(pages); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal }).then((r) => r.json())
        .then((d: { hits: Hit[] }) => { setHits([...d.hits, ...pages]); setI(0); }).catch(() => {});
    }, 120);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q]);

  if (!open) return null;
  const go = (h?: Hit) => { if (!h) return; setOpen(false); router.push(h.href); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setI((x) => Math.min(x + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (hits[i]) go(hits[i]); else { setOpen(false); router.push(`/app?q=${encodeURIComponent(q)}`); } }
  };
  return (
    <div className="cmdk-backdrop" onClick={() => setOpen(false)}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Jump to" onClick={(e) => e.stopPropagation()}>
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search bounties, people, projects or pages"
          role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={hits[i] ? `cmdk-${i}` : undefined} />
        <ul id="cmdk-list" role="listbox">
          {hits.map((h, n) => (
            <li key={`${h.kind}-${h.href}`} id={`cmdk-${n}`} role="option" aria-selected={n === i} onMouseEnter={() => setI(n)} onClick={() => go(h)}>
              <span className={`cmdk-kind k-${h.kind}`}>{LABEL[h.kind]}</span>
              <span className="cmdk-main"><b>{h.title}</b><small>{h.sub}</small></span>
            </li>
          ))}
          {hits.length === 0 && <li className="cmdk-none">Nothing matches. Press Enter to search the board for “{q}”.</li>}
        </ul>
        <p className="cmdk-foot"><kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>Enter</kbd> to open · <kbd>Esc</kbd> to close</p>
      </div>
    </div>
  );
}

/** The header search box: typing or clicking opens the command menu. */
export function SearchTrigger() {
  return (
    <button type="button" className="gnav-search-btn" aria-label="Search (Cmd+K)" onClick={() => window.dispatchEvent(new Event("lonca:search"))}>
      <span>Search</span><kbd>⌘K</kbd>
    </button>
  );
}
