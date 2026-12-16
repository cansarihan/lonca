"use client";
import { useEffect, useRef } from "react";

type Walker = { x: number; y: number; ox: number; oy: number; speed: number; face: 1 | -1; phase: number; moving: boolean };

const FRAME_MS = 110;

/**
 * The guild as a crowd on a canvas. Point anywhere over the hero and the crowd walks over to
 * gather around it, each to its own spot; take the pointer away and they stay where they stopped.
 * Sprites face left, so a walker heading right is drawn mirrored.
 */
export function Runners({ still, run }: { still?: string; run?: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !still) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const host = canvas.closest("section") ?? canvas.parentElement!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const load = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });

    let W = 0, H = 0, walkers: Walker[] = [], raf = 0, last = 0, alive = true, visible = true;
    let pointer: { x: number; y: number } | null = null;
    let stand: HTMLImageElement, frames: HTMLImageElement[] = [];

    // Same seed every load, so the crowd doesn't jump around between visits.
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

    const size = (y: number) => 40 + (y / H) * 46;
    const spawn = () => {
      seed = 7;
      const n = Math.round(Math.min(70, Math.max(22, W / 22)));
      walkers = Array.from({ length: n }, () => {
        const y = H * (0.1 + rand() * 0.72);
        const a = rand() * Math.PI * 2, r = 50 + rand() * 210;
        return { x: rand() * W, y, ox: Math.cos(a) * r, oy: Math.sin(a) * r * 0.45, speed: 70 + rand() * 70, face: rand() > 0.5 ? 1 : -1, phase: rand() * 3, moving: false };
      });
    };

    const fit = () => {
      const b = canvas.getBoundingClientRect();
      const first = W === 0;
      const sx = first ? 1 : b.width / W;
      W = b.width; H = b.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (first) spawn(); else walkers.forEach((w) => { w.x *= sx; });
    };

    const draw = (now: number) => {
      ctx.clearRect(0, 0, W, H);
      const ordered = [...walkers].sort((a, b) => a.y - b.y);
      for (const w of ordered) {
        const s = size(w.y), img = w.moving && frames.length ? frames[Math.floor(now / FRAME_MS + w.phase * 3) % frames.length] : stand;
        const h = s * (img.height / img.width), feet = w.y + s * 0.9;
        ctx.fillStyle = "rgba(11,12,11,0.85)";
        ctx.beginPath(); ctx.ellipse(w.x, feet, s * 0.32, s * 0.07, 0, 0, Math.PI * 2); ctx.fill();
        ctx.save();
        ctx.translate(w.x, feet - h + s * 0.04);
        if (w.face === 1) ctx.scale(-1, 1);
        ctx.drawImage(img, -s / 2, 0, s, h);
        ctx.restore();
      }
    };

    const step = (now: number) => {
      raf = 0;
      if (!alive) return;
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      let busy = false;
      for (const w of walkers) {
        if (!pointer) { w.moving = false; continue; }
        const tx = Math.max(10, Math.min(W - 10, pointer.x + w.ox));
        const ty = Math.max(H * 0.04, Math.min(H * 0.86, pointer.y + w.oy));
        const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
        if (d < 3) { w.moving = false; continue; }
        const v = Math.min(d, w.speed * dt * (0.6 + w.y / H * 0.6));
        w.x += (dx / d) * v; w.y += (dy / d) * v;
        if (Math.abs(dx) > 2) w.face = dx > 0 ? 1 : -1;
        w.moving = true; busy = true;
      }
      draw(now);
      if (busy && visible) raf = requestAnimationFrame(step);
      else last = 0;
    };
    const kick = () => { if (!raf && !calm && visible) raf = requestAnimationFrame(step); };

    const move = (e: PointerEvent) => {
      const b = canvas.getBoundingClientRect();
      pointer = { x: e.clientX - b.left, y: Math.min(H, Math.max(0, e.clientY - b.top)) };
      kick();
    };
    const leave = () => { pointer = null; kick(); };

    const ro = new ResizeObserver(() => { fit(); draw(performance.now()); });
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) kick(); });

    Promise.all([load(still), ...(run ?? []).map(load)]).then(([s, ...r]) => {
      if (!alive) return;
      stand = s; frames = r;
      fit(); draw(0);
      ro.observe(canvas); io.observe(canvas);
      if (!calm) { host.addEventListener("pointermove", move as EventListener); host.addEventListener("pointerleave", leave); }
    }).catch(() => {});

    return () => {
      alive = false; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
      host.removeEventListener("pointermove", move as EventListener); host.removeEventListener("pointerleave", leave);
    };
  }, [still, run]);

  if (!still) return null;
  return <canvas ref={ref} className="runners" aria-hidden />;
}
