"use client";
import { useRef, useState } from "react";
import { Mark } from "./Mark";

// [left %, top px, width px, facing, tilt]. When the pointer is inside the field, each one runs toward it.
const M = [[3,190,70,-1,-6],[14,60,62,1,4],[22,130,84,-1,0],[31,40,70,1,-5],[37,150,100,1,3],[46,20,64,-1,6],[48,120,120,1,0],[57,60,76,-1,-4],[62,160,96,1,-3],[69,30,66,1,5],[74,110,82,-1,0],[80,50,70,1,-6],[84,170,90,-1,4],[92,90,64,1,7]] as const;
const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));

/** The guild running after your pointer. `still` and `run` are mascot images; without them the Lonca mark runs. */
export function Runners({ still, run }: { still?: string; run?: string[] }) {
  const [ptr, setPtr] = useState<{ x: number; y: number; w: number } | null>(null);
  const raf = useRef(0);
  const next = useRef<{ x: number; y: number; w: number } | null>(null);
  function track(e: React.MouseEvent<HTMLDivElement>) {
    const b = e.currentTarget.getBoundingClientRect();
    next.current = { x: e.clientX - b.left, y: e.clientY - b.top, w: b.width };
    if (!raf.current) raf.current = requestAnimationFrame(() => { raf.current = 0; setPtr(next.current); });
  }
  function leave() { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; setPtr(null); }
  return (
    <div className="runners" aria-hidden onMouseMove={track} onMouseLeave={leave}>
      {M.map(([l, t, w, flip, rot], i) => {
        let tx = 0, ty = 0, face: number = flip, r: number = rot;
        if (ptr) {
          const cx = (l / 100) * ptr.w + w / 2, cy = t + w * 0.7;
          const dx = ptr.x - cx, dy = ptr.y - cy;
          tx = clamp(dx * 0.4, 160); ty = clamp(dy * 0.3, 70); face = dx >= 0 ? 1 : -1; r = 0;
        }
        const dur = (0.55 + (i % 5) * 0.12).toFixed(2);
        return (
          <span key={i} className="runner" style={{ left: `${l}%`, top: t, width: w, transform: `translate(${tx}px,${ty}px) scaleX(${face}) rotate(${r}deg)`, transition: `transform ${dur}s cubic-bezier(.2,.7,.3,1)` }}>
            <span className={ptr ? "runner-bob" : undefined} style={{ animationDuration: `${(0.26 + (i % 3) * 0.05).toFixed(2)}s`, animationDelay: `${(i * 0.04).toFixed(2)}s` }}>
              {ptr && run?.length === 3 ? (
                <span className="cyc" style={{ ["--d" as string]: `${(0.36 + (i % 4) * 0.05).toFixed(2)}s` }}>
                  <img className="k1" src={run[0]} alt="" /><img className="k2" src={run[1]} alt="" /><img className="k3" src={run[2]} alt="" />
                </span>
              ) : still ? (
                <img src={still} alt="" />
              ) : (
                <Mark size={w} color="#0b0c0b" />
              )}
            </span>
          </span>
        );
      })}
    </div>
  );
}
