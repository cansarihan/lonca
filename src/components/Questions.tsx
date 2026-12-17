"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useWallet } from "./wallet";
import { useT } from "./LangProvider";
import type { Question } from "@/lib/server/store";

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const FIRST = 5;

/**
 * Someone else's text as React text nodes. Web addresses become links that show only their
 * domain, so a question can't dress a link up as something else.
 */
function Plain({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const at = m.index ?? 0;
    const url = m[0].replace(/[.,;:!?]+$/, "");
    let host = "";
    try {
      const u = new URL(url);
      if (u.protocol === "http:" || u.protocol === "https:") host = u.hostname.replace(/^www\./, "");
    } catch { /* not a real address: stays text */ }
    if (!host) continue;
    if (at > last) out.push(text.slice(last, at));
    out.push(<a key={at} className="qa-link" href={url} target="_blank" rel="noopener noreferrer nofollow ugc" title={url}>{host} ↗</a>);
    last = at + url.length;
  }
  out.push(text.slice(last));
  return <>{out}</>;
}

/** Questions under a bounty. Anyone signed in asks; only the sponsor answers. Each is signed. */
export function Questions({ bounty, sponsor, sponsorName, initial, names }: {
  bounty: number; sponsor: string; sponsorName: string; initial: Question[]; names: Record<string, string | undefined>;
}) {
  const w = useWallet();
  const { t, f } = useT();
  const [list, setList] = useState(initial);
  const [all, setAll] = useState(false);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isSponsor = w.address === sponsor;
  const when = (iso: string) => f.date(Date.parse(iso) / 1000);
  const shown = all ? list : list.slice(0, FIRST);

  async function send(body: Record<string, unknown>, key: string) {
    if (!w.address) return w.openSignIn();
    setBusy(key); setError(null);
    try {
      const r = await w.signedPost<{ questions: Question[] }>(`/api/questions/${bounty}`, body);
      setList(r.questions);
      if (key === "ask") { setText(""); setAll(true); } else setReply((x) => ({ ...x, [key]: "" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="block qa" id="questions">
      <h2>{t("Questions ({n})", { n: list.length })}</h2>
      <p className="muted small">{t("{name} answers here, for everyone.", { name: sponsorName })}</p>
      {list.length === 0 ? (
        <p className="muted small">{t("No questions yet. Ask about scope, format or judging before you start.")}</p>
      ) : (
        <ul className="qa-list">
          {shown.map((q) => (
            <li key={q.id}>
              <p className="qa-q"><Link href={`/u/${q.author}`}>{names[q.author] ?? short(q.author)}</Link> <span className="muted">{when(q.at)}</span></p>
              <p className="qa-text"><Plain text={q.text} /></p>
              {q.answer ? (
                <div className="qa-a">
                  <p className="qa-a-head"><span className="qa-badge">{t("Sponsor")}</span> <strong>{sponsorName}</strong> {q.answeredAt && <span className="muted">{when(q.answeredAt)}</span>}</p>
                  <p><Plain text={q.answer} /></p>
                </div>
              ) : isSponsor ? (
                <div className="qa-reply">
                  <textarea rows={2} value={reply[q.id] ?? ""} onChange={(e) => setReply((x) => ({ ...x, [q.id]: e.target.value }))} maxLength={600} placeholder={t("Answer for everyone")} aria-label={t("Your answer")} />
                  <button className="btn btn-ink btn-sm" disabled={busy !== null || (reply[q.id] ?? "").trim().length < 3} onClick={() => send({ text: reply[q.id], answers: q.id }, q.id)}>
                    {busy === q.id ? t("Signing…") : t("Answer")}
                  </button>
                </div>
              ) : <p className="muted small qa-wait">{t("Waiting for the sponsor.")}</p>}
            </li>
          ))}
        </ul>
      )}
      {list.length > FIRST && (
        <button type="button" className="btn btn-line btn-sm qa-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? t("Show fewer") : <>{t("Show all")} <span className="count">{list.length}</span></>}
        </button>
      )}
      <div className="qa-ask">
        <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={600} placeholder={t("Ask about scope, format or judging")} aria-label={t("Your question")} aria-describedby="qa-safety" />
        <button className="btn btn-gold btn-sm" disabled={busy !== null || (w.address ? text.trim().length < 3 : false)} onClick={() => send({ text }, "ask")}>
          {!w.address ? t("Sign in to ask") : busy === "ask" ? t("Signing…") : t("Ask")}
        </button>
      </div>
      <p className="qa-safety" id="qa-safety"><span aria-hidden>🔒</span> {t("No one will ever ask you for a secret key or a signature here.")}</p>
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
