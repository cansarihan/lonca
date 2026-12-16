import Link from "next/link";

type Action = { label: string; href: string; onClick?: never } | { label: string; onClick: () => void; href?: never };

/**
 * Placeholder rows for empty space: clearly empty, shaped like what will fill it,
 * with the one action that fills it.
 */
export function GhostRows({ n, note, big = false, action }: { n: number; note?: string; big?: boolean; action?: Action }) {
  return (
    <div className={`ghost-rows${big ? " big" : ""}`}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="ghost-row" aria-hidden>
          <span className="ghost ghost-dot" />
          <span className="ghost-col"><span className="ghost ghost-line w60" /><span className="ghost ghost-line w90" /></span>
        </div>
      ))}
      {(note || action) && (
        <div className="ghost-foot">
          {note && <p className="ghost-note">{note}</p>}
          {action && (action.href
            ? <Link href={action.href} className="btn btn-gold btn-sm">{action.label}</Link>
            : <button type="button" className="btn btn-gold btn-sm" onClick={action.onClick}>{action.label}</button>)}
        </div>
      )}
    </div>
  );
}
