"use client";
import { useEffect, useRef, useState } from "react";
import { api, useWallet } from "./wallet";
import { GRANTS, MILESTONES } from "@/lib/grants";

type Application = { id: string; program: string; project: string; at: number; status: "received" | "shortlisted" | "approved" | "declined"; paid?: { milestone: number; amount: number; tx: string }[] };
const STATUS = { received: "Received", shortlisted: "Shortlisted", approved: "Approved", declined: "Declined" };

export function Grants() {
  const w = useWallet();
  const [active, setActive] = useState(0);
  const [project, setProject] = useState("");
  const [plan, setPlan] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [mine, setMine] = useState<Application[]>([]);
  const n = GRANTS.length;
  const g = GRANTS[active];
  const go = (i: number) => setActive((i + n) % n);
  // Drag: the cards follow the pointer, and a release past a third of a card moves to the next one.
  const [drag, setDrag] = useState(0);
  const start = useRef<{ x: number; id: number; moved: boolean } | null>(null);
  const dragged = useRef(false);
  const STEP = 296;
  /** Where card i sits relative to the active one, wrapping so both sides are always filled. */
  const slot = (i: number) => {
    let d = (i - active + n) % n;
    if (d > n / 2) d -= n;
    return d;
  };

  useEffect(() => {
    if (!w.address) return setMine([]);
    api<{ applications: Application[] }>(`/api/grants?address=${w.address}`).then((r) => setMine(r.applications)).catch(() => {});
  }, [w.address]);

  async function apply(e: React.FormEvent) {
    e.preventDefault();
    if (!w.address) return w.openSignIn();
    setBusy(true); setMsg(null);
    try {
      const r = await w.signedPost<{ application: Application }>("/api/grants", { grant: { program: g.slug, project, plan, link } });
      setMine([r.application, ...mine]);
      setProject(""); setPlan(""); setLink("");
      setMsg({ tone: "ok", text: `Application sent to ${g.title}. You'll hear back on your notifications page.` });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : String(err) });
    } finally { setBusy(false); }
  }

  const applied = mine.find((a) => a.program === g.slug && a.status !== "declined");

  return (
    <main className="grants">
      <header className="grants-head">
        <h1>Build it on Stellar. Grow it with a grant.</h1>
        <p>Ask for support for what you&apos;re building. Grants pay in three milestones: finish a stage and its share comes to your wallet.</p>
      </header>

      <div className="grants-glow" aria-hidden>
        {GRANTS.map((p, i) => <img key={p.slug} src={p.image} alt="" className={i === active ? "on" : undefined} />)}
      </div>
      <section className={`carousel${start.current?.moved ? " is-dragging" : ""}`} aria-label="Grant programs" aria-roledescription="carousel" tabIndex={0}
        onKeyDown={(e) => { if (e.key === "ArrowRight") go(active + 1); if (e.key === "ArrowLeft") go(active - 1); }}
        onPointerDown={(e) => { if (e.button !== 0) return; start.current = { x: e.clientX, id: e.pointerId, moved: false }; }}
        onPointerMove={(e) => {
          const st = start.current;
          if (!st || st.id !== e.pointerId) return;
          const dx = e.clientX - st.x;
          if (!st.moved && Math.abs(dx) > 6) { st.moved = true; e.currentTarget.setPointerCapture(e.pointerId); }
          if (st.moved) setDrag(Math.max(-STEP * 1.5, Math.min(STEP * 1.5, dx)));
        }}
        onPointerUp={() => {
          const st = start.current;
          start.current = null;
          dragged.current = Boolean(st?.moved);
          if (!st?.moved) return setDrag(0);
          const steps = Math.round(-drag / STEP) || (Math.abs(drag) > STEP / 3 ? -Math.sign(drag) : 0);
          setDrag(0);
          if (steps) go(active + steps);
        }}
        onPointerCancel={() => { start.current = null; setDrag(0); }}
        onClickCapture={(e) => { if (dragged.current) { e.stopPropagation(); dragged.current = false; } }}>
        <div className="carousel-track">
          {GRANTS.map((p, i) => {
            const d = slot(i);
            return (
            <article key={p.slug} className={`gcard${d === 0 ? " is-active" : d < 0 ? " is-left" : " is-right"}${Math.abs(d) > 1 ? " is-far" : ""}`}
              aria-hidden={i !== active}
              style={{ background: p.tint, ["--tint" as string]: p.tint, ["--x" as string]: `${d * STEP + drag}px`, zIndex: 10 - Math.abs(d) }}>
              <img src={p.image} alt={p.alt} />
              <div className="gcard-glass">
                <div className="gcard-top"><h2>{p.title}</h2><span className="gcard-max">{p.max}</span></div>
                <p>{p.blurb}</p>
                <div className="gcard-tags"><span>{p.open ? `Apply by ${p.due}` : p.due}</span><span>3 milestones</span></div>
                <button type="button" tabIndex={i === active ? 0 : -1}
                  onClick={() => (i === active ? document.getElementById("apply")?.scrollIntoView({ behavior: "smooth", block: "start" }) : go(i))}>
                  {i === active ? (p.open ? "Apply" : "Opens soon") : "Look closer"}
                </button>
              </div>
            </article>
            );
          })}
        </div>
      </section>
      <div className="carousel-nav">
        <button type="button" onClick={() => go(active - 1)} aria-label="Previous program">‹</button>
        <div className="carousel-dots">
          {GRANTS.map((p, i) => <button key={p.slug} type="button" aria-label={p.title} aria-pressed={i === active} onClick={() => go(i)} />)}
        </div>
        <button type="button" onClick={() => go(active + 1)} aria-label="Next program">›</button>
      </div>

      <section className="grant-apply" id="apply" style={{ ["--tint" as string]: g.tint }}>
        <div className="grant-terms">
          <h2>{g.title}</h2>
          <p className="muted">{g.blurb}</p>
          <div className="grant-pills"><span><small>Up to</small>{g.max}</span><span><small>Apply by</small>{g.due}</span></div>
          <h3 className="grant-sub">Paid as you ship</h3>
          <ol className="milestones">
            {MILESTONES.map((m, i) => (
              <li key={m.label} style={{ flexGrow: m.share }}>
                <span className="ms-bar" aria-hidden />
                <b>{m.share}%</b>
                <span>{i + 1}. {m.label}</span>
              </li>
            ))}
          </ol>
          <p className="muted small">Lonca&apos;s team reads every application. Grants run on Stellar testnet while Lonca is in its hackathon phase.</p>
          {mine.length > 0 && (
            <div className="grant-mine">
              <h3>Your applications</h3>
              <ul>{mine.map((a) => <li key={a.id}><span>{a.project}<small> · {GRANTS.find((p) => p.slug === a.program)?.title}</small></span><b className={`gstat gstat-${a.status}`}>{STATUS[a.status]}</b>{(a.paid ?? []).map((p) => <a key={p.tx} className="grant-paid" href={`https://stellar.expert/explorer/testnet/tx/${p.tx}`} target="_blank" rel="noreferrer">Milestone {p.milestone + 1}: {p.amount} USDC ↗</a>)}</li>)}</ul>
            </div>
          )}
        </div>
        {g.open ? (
          applied ? (
            <div className="grant-note">You applied to this program with <b>{applied.project}</b>. Its status is <b>{STATUS[applied.status].toLowerCase()}</b>.</div>
          ) : (
            <form className="grant-form" onSubmit={apply}>
              <label>Project name<input value={project} onChange={(e) => setProject(e.target.value)} maxLength={80} required /></label>
              <label>What will you build?<textarea rows={5} value={plan} onChange={(e) => setPlan(e.target.value)} maxLength={1500} required placeholder="What it does, who it's for, and what each milestone delivers." /></label>
              <label>Code or demo link<input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" required /></label>
              <button className="btn btn-gold btn-block" disabled={busy}>{busy ? "Signing…" : w.address ? "Sign and send application" : "Sign in to apply"}</button>
              <p className="muted small">Your wallet signs the application. It isn&apos;t a payment and costs no fee.</p>
              {msg && <p className={`sq-msg sq-${msg.tone}`} role="status">{msg.text}</p>}
            </form>
          )
        ) : (
          <div className="grant-note">This program isn&apos;t taking applications yet. Turn on &quot;New bounties that match my skills&quot; in your notifications and we&apos;ll tell you when it opens.</div>
        )}
      </section>
    </main>
  );
}
