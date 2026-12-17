"use client";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "./LangProvider";

type Tab = { id: string; label: string; count?: number; body: ReactNode };

/**
 * The bounty page's main column as tabs. The hash (#entries…) or `?tab=` opens a tab directly.
 * `sections` maps an anchor inside a tab to that tab (#questions → brief): the tab opens and
 * the page scrolls to the anchor, so links from before a section moved keep working.
 */
export function DetailTabs({ tabs, label, sections = {} }: { tabs: Tab[]; label?: string; sections?: Record<string, string> }) {
  const { t } = useT();
  const [active, setActive] = useState(tabs[0].id);
  // Keyed on the ids, so a live refresh of the page's data doesn't jump back to an anchor.
  const ids = tabs.map((x) => x.id).join(" ");
  const homes = JSON.stringify(sections);
  useEffect(() => {
    const map = JSON.parse(homes) as Record<string, string>;
    const pick = () => {
      const want = location.hash.slice(1) || new URLSearchParams(location.search).get("tab") || "";
      if (ids.split(" ").includes(want)) return setActive(want);
      const home = Object.hasOwn(map, want) ? map[want] : undefined;
      if (!home) return;
      setActive(home);
      // Wait for the tab to be shown, then bring the section into view.
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(want)?.scrollIntoView({ block: "start" })));
    };
    pick();
    window.addEventListener("hashchange", pick);
    return () => window.removeEventListener("hashchange", pick);
  }, [ids, homes]);
  const go = (id: string) => { setActive(id); history.replaceState(null, "", `${location.pathname}#${id}`); };
  return (
    <div className="dtabs">
      <div className="dtabs-bar" role="tablist" aria-label={label ?? t("Bounty sections")}>
        {tabs.map((x) => (
          <button key={x.id} type="button" role="tab" id={`tab-${x.id}`} aria-selected={active === x.id} aria-controls={`panel-${x.id}`} onClick={() => go(x.id)}>
            {x.label}{x.count !== undefined && <span className="dtabs-count">{x.count}</span>}
          </button>
        ))}
      </div>
      {tabs.map((x) => (
        <div key={x.id} role="tabpanel" id={`panel-${x.id}`} aria-labelledby={`tab-${x.id}`} hidden={active !== x.id} className="dtabs-panel">{x.body}</div>
      ))}
    </div>
  );
}
