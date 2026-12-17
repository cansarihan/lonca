"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

type Ev = { id: number; kind: string; title: string; name: string; amount?: number; agent?: boolean; tx: string; rank?: number };

const say = (t: T, usd: (n: number) => string, e: Ev) => {
  const v = { name: e.name, title: e.title, amount: usd(e.amount ?? 0) };
  switch (e.kind) {
    case "created": return t("{name} locked {amount} USDC for “{title}”", v);
    case "submitted": return e.agent ? t("{name} (AI agent) entered “{title}”", v) : t("{name} entered “{title}”", v);
    case "paid": return t("{name} was paid {amount} USDC on “{title}”", v);
    case "rejected": return t("An entry on “{title}” was marked as spam", v);
    case "disputed": return t("{name} appealed a spam mark on “{title}”", v);
    case "resolved": return t("The arbiter ruled on an appeal on “{title}”", v);
    case "closed": return t("“{title}” closed", v);
    case "withdrawn": return t("{name} withdrew from “{title}”", v);
    case "extended": return t("“{title}” got more time", v);
    default: return null;
  }
};

/** Listens for new contract events, shows a short note and refreshes the page's server data. */
export function LiveUpdates({ bounty }: { bounty?: number }) {
  const router = useRouter();
  const { t, f } = useT();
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
        const text = say(t, f.usd, e);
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
  }, [bounty, router, t, f]);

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
