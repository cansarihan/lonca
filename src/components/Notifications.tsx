"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, useWallet } from "./wallet";
import { GhostRows } from "./Ghost";
import { useT } from "./LangProvider";
import type { Format, T } from "@/lib/t";

type Kind = "won" | "entry" | "answer" | "sponsor" | "match" | "grant" | "square";
type Note = { id: string; kind: Kind; title: string; sub: string; href: string; at: number };

const prefs = (t: T): { kind: Kind; label: string }[] => [
  { kind: "won", label: t("When I win a bounty") },
  { kind: "entry", label: t("Updates on my entries") },
  { kind: "answer", label: t("Answers to my questions and forum posts") },
  { kind: "match", label: t("New bounties that match my skills") },
  { kind: "sponsor", label: t("Activity on bounties I funded") },
  { kind: "grant", label: t("Replies to my grant applications") },
  { kind: "square", label: t("Supporters waiting on the Square") },
];
const READ = "lonca:read";
const SEEN = "lonca:seen-at";
const OFF = "lonca:notes-off";

const readSet = () => new Set<string>(JSON.parse(localStorage.getItem(READ) ?? "[]"));
const seenAt = () => Number(localStorage.getItem(SEEN) ?? 0);
const offSet = () => new Set<Kind>(JSON.parse(localStorage.getItem(OFF) ?? "[]"));

/** Notes for the signed-in account, with unread worked out from what this browser has opened. */
export function useNotes() {
  const w = useWallet();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!w.address) return setNotes(null);
    let live = true;
    const load = () => api<{ notes: Note[] }>(`/api/notifications?address=${w.address}`).then((r) => live && setNotes(r.notes)).catch(() => {});
    load();
    const t = setInterval(load, 60_000);
    const bump = () => setTick((x) => x + 1);
    window.addEventListener("lonca:notes", bump);
    window.addEventListener("storage", bump);
    return () => { live = false; clearInterval(t); window.removeEventListener("lonca:notes", bump); window.removeEventListener("storage", bump); };
  }, [w.address]);
  void tick;
  const off = typeof window === "undefined" ? new Set<Kind>() : offSet();
  const read = typeof window === "undefined" ? new Set<string>() : readSet();
  const since = typeof window === "undefined" ? 0 : seenAt();
  const shown = (notes ?? []).filter((n) => !off.has(n.kind)).map((n) => ({ ...n, unread: n.at > since && !read.has(n.id) }));
  return { notes: notes === null ? null : shown, unread: shown.filter((n) => n.unread).length };
}

const changed = () => window.dispatchEvent(new Event("lonca:notes"));
const markRead = (id: string) => { const r = readSet(); r.add(id); localStorage.setItem(READ, JSON.stringify([...r].slice(-300))); changed(); };

/** The bell in the header, with the unread count. */
export function Bell() {
  const { unread } = useNotes();
  const { t } = useT();
  return (
    <Link href="/me/notifications" className="gnav-icon bell" aria-label={unread ? t("Notifications, {n} unread", { n: unread }) : t("Notifications")}>
      <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 3 7 3 7H3s3-1 3-7" /><path d="M10 20a2 2 0 0 0 4 0" /></svg>
      {unread > 0 && <span className="bell-count">{unread > 9 ? "9+" : unread}</span>}
    </Link>
  );
}

const when = (f: Format, at: number) => {
  if (new Date(at * 1000).toDateString() === new Date().toDateString()) return f.date(at, { hour: "2-digit", minute: "2-digit" });
  return Date.now() / 1000 - at < 6 * 86_400 ? f.date(at, { weekday: "long" }) : f.date(at);
};

export function NotificationsPage() {
  const w = useWallet();
  const { notes, unread } = useNotes();
  const { t, f } = useT();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [, setTick] = useState(0);
  const prefsOff = typeof window === "undefined" ? new Set<Kind>() : offSet();
  const toggle = useCallback((k: Kind) => {
    const o = offSet(); if (o.has(k)) o.delete(k); else o.add(k);
    localStorage.setItem(OFF, JSON.stringify([...o])); changed(); setTick((x) => x + 1);
  }, []);
  if (!w.address) return <div className="notes-empty"><img src="/mascot/still.png" alt="" width={44} height={62} /><p>{t("Sign in to see your notifications.")}</p><button className="btn btn-gold" onClick={w.openSignIn}>{t("Sign in")}</button></div>;
  const list = (notes ?? []).filter((n) => tab === "all" || n.unread);
  return (
    <div className="notes">
      <section>
        <div className="notes-head">
          <h1>{t("Notifications")}</h1>
          <button type="button" className="btn btn-line btn-sm" disabled={!unread} title={unread ? undefined : notes === null ? t("Loading your notifications") : t("Nothing unread: every notification here is already read.")} onClick={() => { localStorage.setItem(SEEN, String(Math.floor(Date.now() / 1000))); changed(); }}>{t("Mark all as read")}</button>
        </div>
        <div className="tabs" role="tablist" aria-label={t("Filter notifications")}>
          <button type="button" role="tab" aria-selected={tab === "all"} onClick={() => setTab("all")}>{t("All")}</button>
          <button type="button" role="tab" aria-selected={tab === "unread"} onClick={() => setTab("unread")}>{t("Unread ({n})", { n: unread })}</button>
        </div>
        {notes === null ? (
          <div className="notes-loading" role="status" aria-busy="true"><span className="sr">{t("Loading your notifications")}</span><GhostRows n={5} /></div>
        ) : list.length === 0 ? (
          <div className="notes-empty"><img src="/mascot/still.png" alt="" width={44} height={62} /><p>{tab === "unread" ? t("No unread notifications.") : t("Nothing yet. Enter a bounty or post one and updates land here.")}</p>{tab !== "unread" && <Link href="/app" className="btn btn-gold btn-sm">{t("Browse bounties")}</Link>}</div>
        ) : (
          <ul className="note-list">
            {list.map((n) => (
              <li key={n.id}>
                <Link href={n.href} className={`note${n.unread ? " is-unread" : ""}`} onClick={() => markRead(n.id)}>
                  <span className={`note-dot k-${n.kind}`} aria-hidden />
                  <span className="note-body"><b>{n.title}</b><span>{n.sub}</span></span>
                  <time dateTime={new Date(n.at * 1000).toISOString()}>{when(f, n.at)}</time>
                  {n.unread && <span className="sr">{t("unread")}</span>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <aside className="notes-prefs">
        <h2>{t("What should I hear about?")}</h2>
        <ul>
          {prefs(t).map((p) => (
            <li key={p.kind}><label><input type="checkbox" checked={!prefsOff.has(p.kind)} onChange={() => toggle(p.kind)} /> {p.label}</label></li>
          ))}
        </ul>
        <p className="muted small">{t("These settings stay in this browser. Lonca never sends you a private message asking for a payment or a signature. Prizes only come from the bounty's contract.")}</p>
      </aside>
    </div>
  );
}
