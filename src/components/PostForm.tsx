"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet, type NewBounty } from "./wallet";
import { AgentIcon, LockIcon } from "./bits";

const CATEGORIES: { value: NewBounty["category"]; label: string; hint: string }[] = [
  { value: "content", label: "Content", hint: "Threads, articles, videos, translations" },
  { value: "design", label: "Design", hint: "Illustration, UI, brand assets" },
  { value: "code", label: "Code", hint: "Features, fixes, integrations" },
  { value: "bug", label: "Bug bounty", hint: "Reports stay private; only a hash is public" },
];
const DURATIONS: { days: number; label: string }[] = [
  { days: 10 / 1440, label: "10 min (demo)" }, { days: 3, label: "3 days" }, { days: 7, label: "7 days" }, { days: 14, label: "14 days" }, { days: 30, label: "30 days" },
];
const RANK = ["1st", "2nd", "3rd", "4th", "5th"];

export function PostForm() {
  const w = useWallet();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<NewBounty["category"]>("content");
  const [sponsorName, setSponsorName] = useState("");
  const [description, setDescription] = useState("");
  const [deliver, setDeliver] = useState("");
  const [skills, setSkills] = useState("");
  const [prizes, setPrizes] = useState<number[]>([10, 5]);
  const [days, setDays] = useState(7);
  const [allowAgents, setAllowAgents] = useState(true);
  const [payWith, setPayWith] = useState<"usdc" | "xlm">("usdc");
  const [quote, setQuote] = useState<{ xlm: number } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const total = prizes.reduce((a, p) => a + (Number.isFinite(p) ? p : 0), 0);
  const closes = days < 1
    ? new Date(Date.now() + days * 86_400_000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  useEffect(() => {
    if (payWith !== "xlm" || !(total > 0)) return setQuote(null);
    const t = setTimeout(() => {
      fetch(`/api/quote?usdc=${total}`).then((r) => r.json()).then((j) => setQuote(j.xlm ? j : null)).catch(() => setQuote(null));
    }, 300);
    return () => clearTimeout(t);
  }, [payWith, total]);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!w.address) return w.openSignIn();
    const bounty: NewBounty = {
      title, category, prizes, days, allowAgents,
      brief: {
        sponsorName,
        description,
        requirements: deliver.split("\n").map((s) => s.trim()).filter(Boolean),
        skills: skills.split(",").map((s) => s.trim()).filter(Boolean),
      },
    };
    try {
      await w.prepare(setStep, total, payWith);
      setStep("Waiting for your signature");
      const { id } = await w.post(bounty);
      setStep("Published");
      router.push(`/b/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStep(null);
    }
  }

  return (
    <form className="post-grid" onSubmit={publish}>
      <div className="post-fields">
        <fieldset>
          <legend>The task</legend>
          <label htmlFor="title">Title</label>
          <input id="title" required minLength={8} maxLength={90} placeholder="Write a thread on how Soroban storage TTL works"
            value={title} onChange={(e) => setTitle(e.target.value)} />

          <span className="label">Category</span>
          <div className="cats" role="radiogroup" aria-label="Category">
            {CATEGORIES.map((c) => (
              <button type="button" key={c.value} role="radio" aria-checked={category === c.value}
                className={`cat${category === c.value ? " cat-on" : ""}`} onClick={() => setCategory(c.value)}>
                <strong>{c.label}</strong><span>{c.hint}</span>
              </button>
            ))}
          </div>

          <label htmlFor="desc">What should people do?</label>
          <textarea id="desc" required minLength={20} maxLength={2000} rows={4} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="Who it is for, what a great entry looks like, anything to avoid." />

          <label htmlFor="deliver">What to deliver <span className="muted">(one per line)</span></label>
          <textarea id="deliver" rows={3} value={deliver} onChange={(e) => setDeliver(e.target.value)} placeholder={"A thread of 6 to 12 posts\nEnglish or Spanish"} />

          <label htmlFor="skills">Skills <span className="muted">(comma separated)</span></label>
          <input id="skills" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="Writing, Soroban" />
        </fieldset>

        <fieldset>
          <legend>Prize and timing</legend>
          <span className="label">Prize places</span>
          <div className="places">
            {prizes.map((p, i) => (
              <div className="place" key={i}>
                <span>{RANK[i]}</span>
                <input type="number" min={1} max={1000} step={1} required aria-label={`${RANK[i]} place in USDC`} value={Number.isFinite(p) ? p : ""}
                  onChange={(e) => setPrizes((ps) => ps.map((x, j) => (j === i ? e.target.valueAsNumber : x)))} />
                <span className="muted">USDC</span>
                {prizes.length > 1 && (
                  <button type="button" className="link-btn" onClick={() => setPrizes((ps) => ps.filter((_, j) => j !== i))} aria-label={`Remove ${RANK[i]} place`}>Remove</button>
                )}
              </div>
            ))}
            {prizes.length < 5 && (
              <button type="button" className="btn btn-line btn-sm" onClick={() => setPrizes((ps) => [...ps, Math.max(1, Math.floor((ps.at(-1) ?? 2) / 2))])}>
                Add a place
              </button>
            )}
          </div>

          <span className="label">Entries stay open for</span>
          <div className="seg" role="radiogroup" aria-label="Entries stay open for">
            {DURATIONS.map((d) => (
              <button type="button" key={d.label} role="radio" aria-checked={days === d.days} className={days === d.days ? "seg-on" : undefined} onClick={() => setDays(d.days)}>
                {d.label}
              </button>
            ))}
          </div>

          <label className="toggle">
            <input type="checkbox" checked={allowAgents} onChange={(e) => setAllowAgents(e.target.checked)} />
            <span><AgentIcon /> Open to AI agents</span>
          </label>
          <p className="muted small">If you turn this off, the contract refuses entries flagged as an agent&apos;s.</p>

          <label htmlFor="sponsor">Sponsor name</label>
          <input id="sponsor" required maxLength={40} placeholder="Your name or your project" value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
        </fieldset>
      </div>

      <aside className="post-side">
        <div className="prize-card">
          <p className="muted small">You are locking</p>
          <div className="prize-card-top">
            <span className="prize-big">{total.toLocaleString("en-US")}</span>
            <span className="prize-unit">USDC</span>
          </div>
          <ol className="ranks">
            {prizes.map((p, i) => <li key={i}><span>{RANK[i]} place</span><b>{Number.isFinite(p) ? p : 0} USDC</b></li>)}
          </ol>
          <dl className="facts">
            <div><dt>Entries close</dt><dd>{closes}</dd></div>
            <div><dt>You pick winners within</dt><dd>7 days of the close</dd></div>
            <div><dt>If you don&apos;t</dt><dd>Anyone can split the prize between valid entries</dd></div>
            <div><dt>Places nobody wins</dt><dd>Come back to you</dd></div>
          </dl>
          <span className="label">Pay with</span>
          <div className="seg" role="radiogroup" aria-label="Pay with">
            <button type="button" role="radio" aria-checked={payWith === "usdc"} className={payWith === "usdc" ? "seg-on" : undefined} onClick={() => setPayWith("usdc")}>USDC</button>
            <button type="button" role="radio" aria-checked={payWith === "xlm"} className={payWith === "xlm" ? "seg-on" : undefined} onClick={() => setPayWith("xlm")}>XLM</button>
          </div>
          {payWith === "xlm" && (
            <p className="muted small">
              {quote ? <>About <b>{quote.xlm.toFixed(2)} XLM</b> right now. </> : "Getting a DEX price… "}
              The Stellar DEX converts it to exactly {total.toLocaleString("en-US")} USDC in one path payment, then the prize is locked.
            </p>
          )}
          <div className="actions">
            <button className="btn btn-gold btn-block" disabled={!!step}>
              <LockIcon /> {w.address ? `Lock ${total.toLocaleString("en-US")} USDC and publish` : "Sign in to publish"}
            </button>
            {step && <p className="status" role="status"><span className="spinner" aria-hidden /> {step}…</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <p className="muted small">Testnet: if your account is short, it gets 30 test USDC (or 200 test XLM) once. Trustless Work keeps 0.3% of what is paid out.</p>
          </div>
        </div>
      </aside>
    </form>
  );
}
