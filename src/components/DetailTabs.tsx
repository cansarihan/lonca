"use client";
import { useEffect, useState, type ReactNode } from "react";

type Tab = { id: string; label: string; count?: number; body: ReactNode };

/** The bounty page's main column as tabs. The hash (#entries, #questions…) opens a tab directly. */
export function DetailTabs({ tabs, label = "Bounty sections" }: { tabs: Tab[]; label?: string }) {
  const [active, setActive] = useState(tabs[0].id);
  useEffect(() => {
    const pick = () => { const h = location.hash.slice(1); if (tabs.some((t) => t.id === h)) setActive(h); };
    pick();
    window.addEventListener("hashchange", pick);
    return () => window.removeEventListener("hashchange", pick);
  }, [tabs]);
  const go = (id: string) => { setActive(id); history.replaceState(null, "", `#${id}`); };
  return (
    <div className="dtabs">
      <div className="dtabs-bar" role="tablist" aria-label={label}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-selected={active === t.id} aria-controls={`panel-${t.id}`} onClick={() => go(t.id)}>
            {t.label}{t.count !== undefined && <span className="dtabs-count">{t.count}</span>}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={active !== t.id} className="dtabs-panel">{t.body}</div>
      ))}
    </div>
  );
}
