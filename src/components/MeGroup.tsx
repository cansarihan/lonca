"use client";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

type Tab = { id: string; label: string; body: ReactNode };

/**
 * A titled card that holds related account actions behind a segmented switch.
 * Every panel stays mounted (only hidden), so half-filled forms keep what was typed.
 */
export function MeGroup({ title, note, tabs, label }: { title: string; note?: string; tabs: Tab[]; label: string }) {
  const [on, setOn] = useState(tabs[0]?.id);
  const base = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const keys = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const n = (i + step + tabs.length) % tabs.length;
    setOn(tabs[n].id);
    refs.current[n]?.focus();
  };
  return (
    <section className="prize-card me-group">
      <h2 className="me-group-title">{title}</h2>
      {note && <p className="muted small">{note}</p>}
      <div className="dtabs-bar me-group-bar" role="tablist" aria-label={label}>
        {tabs.map((x, i) => (
          <button key={x.id} ref={(el) => { refs.current[i] = el; }} type="button" role="tab" id={`${base}-t-${x.id}`}
            aria-selected={on === x.id} aria-controls={`${base}-p-${x.id}`} tabIndex={on === x.id ? 0 : -1}
            onClick={() => setOn(x.id)} onKeyDown={(e) => keys(e, i)}>{x.label}</button>
        ))}
      </div>
      {tabs.map((x) => (
        <div key={x.id} role="tabpanel" id={`${base}-p-${x.id}`} aria-labelledby={`${base}-t-${x.id}`} hidden={on !== x.id} className="me-group-panel">
          {x.body}
        </div>
      ))}
    </section>
  );
}
