"use client";
import { useEffect, useState } from "react";

/** Time left until `to` (unix seconds), ticking every second. */
export function Countdown({ to, done = "Closed" }: { to: number; done?: string }) {
  // Start empty so the server's clock never has to match the browser's.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  if (now === null) return <span className="countdown mono">&nbsp;</span>;
  const s = to - now;
  if (s <= 0) return <>{done}</>;
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return <span className="countdown mono">{d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m` : `${pad(h)}:${pad(m)}:${pad(sec)}`}</span>;
}

/** Copy the page's link, or share it on X. A bounty passes its title and prize; other pages pass `text`. */
export function Share({ title, total, text: given }: { title?: string; total?: string; text?: string }) {
  const [copied, setCopied] = useState(false);
  const [url, setUrl] = useState("");
  useEffect(() => setUrl(window.location.href), []);
  const text = given ?? `${title}: ${total} USDC, already locked in escrow on Stellar.`;
  return (
    <div className="share">
      <button type="button" className="btn btn-line btn-sm" onClick={() => { void navigator.clipboard.writeText(window.location.href); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
        {copied ? "Link copied" : "Copy link"}
      </button>
      <a className="btn btn-line btn-sm" target="_blank" rel="noreferrer"
        href={`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`}>Share on X</a>
    </div>
  );
}
