"use client";
import { useEffect, useRef, useState } from "react";
import { api, useWallet } from "./wallet";
import { MILESTONES, type GrantProgram } from "@/lib/grants";

type Application = { id: string; program: string; project: string; at: number; status: "received" | "shortlisted" | "approved" | "declined"; paid?: { milestone: number; amount: number; tx: string }[] };
const STATUS = { received: "Received", shortlisted: "Shortlisted", approved: "Approved", declined: "Declined" };

export function Grants({ programs: GRANTS }: { programs: GrantProgram[] }) {
  const w = useWallet();
  const [active, setActive] = useState(0);
  const [project, setProject] = useState("");
  const [plan, setPlan] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [mine, setMine] = useState<Application[]>([]);
  const g = GRANTS[active];
  const row = useRef<HTMLDivElement>(null);
  // Drag to scroll the program row with a mouse; touch scrolls natively.
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const pick = (i: number) => {
    setActive(i);
    row.current?.querySelectorAll<HTMLElement>(".gp")[i]?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
  };
  const pool = GRANTS.reduce((acc, p) => {
    const [num, unit] = p.max.split(" ");
    acc[unit] = (acc[unit] ?? 0) + Number(num.replace(/,/g, ""));
    return acc;
  }, {} as Record<string, number>);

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
      <header className="gh">
        <div className="gh-copy">
          <h1>Build it on Stellar. Grow it with a grant.</h1>
          <p>Ask for support for what you&apos;re building. Every grant pays in three milestones, so a finished stage is a paid stage.</p>
          <dl className="gh-stats">
            <div><dt>Programs</dt><dd>{GRANTS.length}</dd></div>
            <div><dt>Grant pool</dt><dd>{Object.entries(pool).map(([u, v]) => `${v.toLocaleString("en-US")} ${u}`).join(" + ")}</dd></div>
            <div><dt>Paid in</dt><dd>3 milestones</dd></div>
          </dl>
          <a className="btn btn-gold" href="#apply">Apply for a grant</a>
        </div>
        <div className="gh-stage" aria-hidden>
          <div className="gh-tile"><img src="/mascot/still.png" alt="" width={150} height={232} /></div>
          <div className="gh-chip gh-chip-a"><span className="gh-dot">✓</span><span><b>Milestone 1 paid</b><small>30% · 750 USDC</small></span></div>
          <div className="gh-chip gh-chip-b"><span><b>Under review</b><small>Read by Lonca&apos;s grant team</small></span></div>
        </div>
      </header>

      <section className="gp-wrap" aria-label="Grant programs">
        <div className="gp-head">
          <h2>Programs</h2>
          <div className="gp-arrows">
            <button type="button" onClick={() => pick((active - 1 + GRANTS.length) % GRANTS.length)} aria-label="Previous program">‹</button>
            <button type="button" onClick={() => pick((active + 1) % GRANTS.length)} aria-label="Next program">›</button>
          </div>
        </div>
        <div className="gp-row" ref={row}
          onPointerDown={(e) => { if (e.pointerType !== "mouse" || e.button !== 0) return; drag.current = { x: e.clientX, left: e.currentTarget.scrollLeft, moved: false }; }}
          onPointerMove={(e) => { const d = drag.current; if (!d) return; const dx = e.clientX - d.x; if (Math.abs(dx) > 5) { d.moved = true; e.currentTarget.classList.add("is-dragging"); } e.currentTarget.scrollLeft = d.left - dx; }}
          onPointerUp={(e) => { e.currentTarget.classList.remove("is-dragging"); setTimeout(() => { drag.current = null; }, 0); }}
          onPointerLeave={(e) => { e.currentTarget.classList.remove("is-dragging"); drag.current = null; }}
          onClickCapture={(e) => { if (drag.current?.moved) { e.stopPropagation(); e.preventDefault(); } }}>
          {GRANTS.map((p, i) => (
            <button key={p.slug} type="button" className={`gp${i === active ? " on" : ""}`} aria-pressed={i === active} onClick={() => pick(i)}>
              <span className="gp-art" style={{ background: p.tint }}><img src={p.image} alt={p.alt} draggable={false} /></span>
              <span className="gp-body">
                <span className="gp-top"><b>{p.title}</b><span className={`gp-state${p.open ? "" : " soon"}`}>{p.open ? "Open" : "Soon"}</span></span>
                <span className="gp-blurb">{p.blurb}</span>
                <span className="gp-foot"><span><small>Up to</small>{p.max}</span><span><small>{p.open ? "Apply by" : "Status"}</small>{p.due}</span></span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section className="grant-apply" id="apply" style={{ ["--tint" as string]: g.tint }}>
        <div className="grant-terms">
          <div className="grant-title"><span className="grant-badge" style={{ background: g.tint }}><img src="/mascot/still.png" alt="" width={26} height={40} /></span><div><small>Applying to</small><h2>{g.title}</h2></div></div>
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
