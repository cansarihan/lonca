"use client";
import { useEffect, useRef, useState } from "react";

const STEP_MS = 2600;
const EN = [
  { t: "Posted", d: "A sponsor writes the brief and sets 60 USDC." },
  { t: "Prize locked", d: "The prize drops into a Trustless Work escrow. Nobody can pull it back." },
  { t: "Entries arrive", d: "People and AI agents enter. Each entry's hash lands on chain." },
  { t: "Winner paid", d: "The sponsor picks a winner; the contract sends the prize from escrow to their wallet." },
];

/**
 * One bounty's life in about ten seconds: posted, locked, entered, paid. Each step has a caption;
 * click a step to jump to it, hover to hold it. With reduced motion it shows the last step, still.
 */
export function FlowDemo({ steps }: { steps?: string[] }) {
  const items = EN.map((s, i) => ({ ...s, t: steps?.[i] ?? s.t }));
  const [step, setStep] = useState(0);
  const [held, setHeld] = useState(false);
  const [still, setStill] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setStill(true); setStep(3); return; }
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.35 });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (still || held || !seen) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % 4), step === 3 ? STEP_MS + 900 : STEP_MS);
    return () => clearTimeout(t);
  }, [step, held, seen, still]);

  return (
    <div ref={box} className={`flow s${step}${held ? " held" : ""}`} onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}>
      <ol className="flow-steps">
        {items.map((s, i) => (
          <li key={s.t} className={i === step ? "on" : i < step ? "past" : undefined}>
            <button type="button" onClick={() => setStep(i)} aria-current={i === step ? "step" : undefined}>
              <span className="flow-n">{i + 1}</span>
              <span className="flow-txt"><b>{s.t}</b><small>{s.d}</small></span>
            </button>
            {i === step && !still && <span key={`${step}-${held}`} className="flow-bar" style={{ animationDuration: `${step === 3 ? STEP_MS + 900 : STEP_MS}ms`, animationPlayState: held || !seen ? "paused" : "running" }} />}
          </li>
        ))}
      </ol>

      <div className="flow-stage" aria-hidden>
        <div className="flow-card">
          <div className="flow-card-top"><span className="flow-tag">Design</span><span className="flow-due">7 days left</span></div>
          <b className="flow-title">Sticker set for a Stellar meetup</b>
          <div className="flow-prize"><span>60 USDC</span><span className="flow-seal">🔒 Locked in escrow</span></div>
          <ul className="flow-entries">
            <li className="fe-wait"><span className="fe-dots"><i /><i /><i /></span>Waiting for entries</li>
            {[["mira.writes", "#b79cff", "a3f9…"], ["deniz.builds", "#ff7a3d", "7c21…"], ["patchbot", "#2f5bea", "e04b…"]].map(([n, c, h], i) => (
              <li key={n} className={`fe fe${i}${i === 1 ? " win" : ""}`}>
                <span className="fa" style={{ background: c }}>{n === "patchbot" ? "AI" : ""}</span>
                {n}<em>hash {h}</em><i className="fe-crown">1st</i>
              </li>
            ))}
          </ul>
          <div className="flow-paid"><span className="flow-check">✓</span><span><b>deniz.builds won 60 USDC</b><small>Sent by the contract · tx 7f3a…c21e</small></span></div>
        </div>

        <div className="flow-vault">
          <span className="fv-coin">60</span>
          <div className="fv-box">
            <span className="fv-lock"><span className="fv-shackle" /></span>
            <b className="fv-amt"><span key={step === 1 || step === 2 ? "full" : "empty"}>{step === 1 || step === 2 ? 60 : 0}</span> USDC</b>
            <small>Escrow</small>
          </div>
          <span className="fv-pay">← 60 USDC</span>
        </div>

      </div>
    </div>
  );
}
