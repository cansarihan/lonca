"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Ev = { id: number; kind: string; title: string; name: string; amount?: number; agent?: boolean; tx: string; rank?: number };

const say = (e: Ev) => {
  switch (e.kind) {
    case "created": return `${e.name} locked ${e.amount} USDC for “${e.title}”`;
    case "submitted": return `${e.name}${e.agent ? " (AI agent)" : ""} entered “${e.title}”`;
    case "paid": return `${e.name} was paid ${e.amount} USDC on “${e.title}”`;
    case "rejected": return `An entry on “${e.title}” was marked as spam`;
    case "disputed": return `${e.name} appealed a spam mark on “${e.title}”`;
    case "resolved": return `The arbiter ruled on an appeal on “${e.title}”`;
    case "closed": return `“${e.title}” closed`;
    case "withdrawn": return `${e.name} withdrew from “${e.title}”`;
    case "extended": return `“${e.title}” got more time`;
    default: return null;
  }
};

/** Listens for new contract events, shows a short note and refreshes the page's server data. */
export function LiveUpdates({ bounty }: { bounty?: number }) {
  const router = useRouter();
  const [notes, setNotes] = useState<{ key: string; text: string; tx: string }[]>([]);
  const last = useRef(0);
  useEffect(() => {
    if (typeof EventSource === "undefined") return;
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout>;
    const open = () => {
      es = new EventSource(bounty ? `/api/stream?bounty=${bounty}` : "/api/stream");
      es.onmessage = (m) => {
        const e = JSON.parse(m.data) as Ev;
        const text = say(e);
        if (!text) return;
        const key = `${e.tx}:${e.kind}:${e.rank ?? ""}:${Math.random()}`;
        setNotes((n) => [...n.slice(-2), { key, text, tx: e.tx }]);
        setTimeout(() => setNotes((n) => n.filter((x) => x.key !== key)), 7000);
        // Re-render server data at most every few seconds, so a burst is one refresh.
        if (Date.now() - last.current > 3000) { last.current = Date.now(); router.refresh(); }
      };
      es.onerror = () => { es?.close(); retry = setTimeout(open, 10_000); };
    };
    open();
    return () => { es?.close(); clearTimeout(retry); };
  }, [bounty, router]);

  return (
    <div className="live-notes" aria-live="polite">
      {notes.map((n) => (
        <a key={n.key} className="live-note" href={`https://stellar.expert/explorer/testnet/tx/${n.tx}`} target="_blank" rel="noreferrer">
          <span className="live-dot" aria-hidden /> {n.text}
        </a>
      ))}
    </div>
  );
}
