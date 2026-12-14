"use client";
import { useState } from "react";
import Link from "next/link";
import { useWallet } from "./wallet";
import type { Question } from "@/lib/server/store";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Questions under a bounty. Anyone signed in asks; only the sponsor answers. Each is signed. */
export function Questions({ bounty, sponsor, sponsorName, initial, names }: {
  bounty: number; sponsor: string; sponsorName: string; initial: Question[]; names: Record<string, string | undefined>;
}) {
  const w = useWallet();
  const [list, setList] = useState(initial);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isSponsor = w.address === sponsor;

  async function send(body: Record<string, unknown>, key: string) {
    if (!w.address) return w.openSignIn();
    setBusy(key); setError(null);
    try {
      const r = await w.signedPost<{ questions: Question[] }>(`/api/questions/${bounty}`, body);
      setList(r.questions);
      if (key === "ask") setText(""); else setReply((x) => ({ ...x, [key]: "" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="block qa">
      <h2>Questions <span className="count">{list.length}</span></h2>
      <p className="muted small">Ask before you start. {sponsorName} answers here, so everyone works from the same brief.</p>
      {list.length > 0 && (
        <ul className="qa-list">
          {list.map((q) => (
            <li key={q.id}>
              <p className="qa-q"><Link href={`/u/${q.author}`}>{names[q.author] ?? short(q.author)}</Link> <span className="muted">{when(q.at)}</span></p>
              <p className="qa-text">{q.text}</p>
              {q.answer ? (
                <div className="qa-a"><strong>{sponsorName}</strong> <span className="muted">{q.answeredAt && when(q.answeredAt)}</span><p>{q.answer}</p></div>
              ) : isSponsor ? (
                <div className="qa-reply">
                  <textarea rows={2} value={reply[q.id] ?? ""} onChange={(e) => setReply((x) => ({ ...x, [q.id]: e.target.value }))} placeholder="Answer for everyone" aria-label="Your answer" />
                  <button className="btn btn-ink btn-sm" disabled={busy !== null || (reply[q.id] ?? "").trim().length < 3} onClick={() => send({ text: reply[q.id], answers: q.id }, q.id)}>
                    {busy === q.id ? "Signing…" : "Answer"}
                  </button>
                </div>
              ) : <p className="muted small">Waiting for the sponsor.</p>}
            </li>
          ))}
        </ul>
      )}
      <div className="qa-ask">
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={600} placeholder="Ask about scope, format or judging" aria-label="Your question" />
        <button className="btn btn-gold btn-sm" disabled={busy !== null || (w.address ? text.trim().length < 3 : false)} onClick={() => send({ text }, "ask")}>
          {!w.address ? "Sign in to ask" : busy === "ask" ? "Signing…" : "Ask"}
        </button>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
