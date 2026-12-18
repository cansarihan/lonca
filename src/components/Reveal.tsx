"use client";
import { useEffect } from "react";

/**
 * Arms the pen drawings inside #id: each `.sk` starts undrawn and draws itself once it is
 * mostly on screen. Without JavaScript, or with reduced motion, the drawings are simply there.
 */
export function Reveal({ id }: { id: string }) {
  useEffect(() => {
    const root = document.getElementById(id);
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver((seen) => {
      for (const e of seen) if (e.isIntersecting) { e.target.classList.add("on"); io.unobserve(e.target); }
    }, { threshold: 0.4 });
    const all = root.querySelectorAll(".sk, .hd-row");
    // Anything already on screen when the page arms is shown drawn, so nothing blinks out.
    const vh = innerHeight;
    all.forEach((n) => { if (n.getBoundingClientRect().top < vh * 0.8) n.classList.add("on"); });
    root.classList.add("hd-armed");
    all.forEach((n) => { if (!n.classList.contains("on")) io.observe(n); });
    return () => io.disconnect();
  }, [id]);
  return null;
}
