"use client";
import { MAX_PLACES, placeName } from "@/lib/places";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet, ApprovalNeeded, type NewBounty } from "./wallet";
import { AgentIcon, LockIcon } from "./bits";

const CATEGORIES: { value: NewBounty["category"]; label: string; hint: string }[] = [
  { value: "content", label: "Content", hint: "Threads, articles, videos, translations" },
  { value: "design", label: "Design", hint: "Illustration, UI, brand assets" },
  { value: "code", label: "Code", hint: "Features, fixes, integrations" },
  { value: "bug", label: "Bug bounty", hint: "Reports are sealed to your key; only you can read them" },
];
const DURATIONS: { days: number; label: string }[] = [
  { days: 10 / 1440, label: "10 min (demo)" }, { days: 3, label: "3 days" }, { days: 7, label: "7 days" }, { days: 14, label: "14 days" }, { days: 30, label: "30 days" },
];

type Template = { name: string; title: string; category: NewBounty["category"]; description: string; deliver: string; skills: string; prizes: number[]; days: number; allowAgents: boolean };
/** Briefs that tend to get good entries, to edit rather than write from scratch. */
const TEMPLATES: Template[] = [
  {
    name: "Translation", category: "content", prizes: [30, 15], days: 7, allowAgents: true,
    title: "Translate our docs into Spanish and Turkish",
    description: "Translate the getting-started guide (about 1,200 words) so builders in Latin America and Türkiye can follow it. Keep code and product names in English. A native speaker will review the best entries.",
    deliver: "A pull request or a Google Doc with the translation\nOne language per entry is fine\nA short note on terms you chose to leave in English",
    skills: "Spanish, Turkish, Technical writing",
  },
  {
    name: "Design", category: "design", prizes: [40, 20, 10], days: 14, allowAgents: false,
    title: "Design a sticker sheet for our next meetup",
    description: "Six stickers that work at 5 cm, printed on white vinyl. Use our colours and logo; playful is good, cluttered is not. We print the winning sheet for the next meetup.",
    deliver: "SVG or PDF files, one per sticker\nA preview of the full sheet\nOriginal work only",
    skills: "Illustration, Print",
  },
  {
    name: "Bug bounty", category: "bug", prizes: [150, 75, 25], days: 30, allowAgents: true,
    title: "Find a bug in our Soroban contract",
    description: "Look for ways to move funds the rules don't allow, lock funds forever, or make a call fail for everyone. Reports stay private: only their hash is public, which proves who found it first.",
    deliver: "Steps to reproduce on testnet\nWhat an attacker gains\nA suggested fix if you have one",
    skills: "Rust, Soroban, Security",
  },
  {
    name: "Thread", category: "content", prizes: [15, 8, 4], days: 7, allowAgents: true,
    title: "Write a thread explaining what we built",
    description: "Explain our project to someone who has never used Stellar: what problem it solves, how it works, and one thing that surprised you. Plain language, no hype.",
    deliver: "A thread on X or Bluesky, 6 to 12 posts\nAt least one screenshot or diagram",
    skills: "Writing, Stellar",
  },
  {
    name: "Code fix", category: "code", prizes: [50], days: 7, allowAgents: true,
    title: "Fix an open issue in our repo",
    description: "Pick the issue linked below, fix it with a test, and open a pull request. The first PR that is merged wins.",
    deliver: "A pull request with a test\nA one-paragraph summary of the change",
    skills: "TypeScript, Testing",
  },
];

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
  const [buildersOnly, setBuildersOnly] = useState(false);
  const [payWith, setPayWith] = useState<"usdc" | "xlm">("usdc");
  const [quote, setQuote] = useState<{ xlm: number } | null>(null);
  const [currency, setCurrency] = useState<string>("USDC");
  const [fx, setFx] = useState<{ usdPerUnit: number; at: number } | null>(null);
  const fiat = currency !== "USDC";
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const total = prizes.reduce((a, p) => a + (Number.isFinite(p) ? p : 0), 0);
  // What the escrow will hold in USDC. For a local-currency prize the contract fixes this
  // at Reflector's price when it locks; this preview uses the same feed.
  const usdcTotal = fiat ? (fx ? Math.ceil(total * fx.usdPerUnit * 100) / 100 : 0) : total;
  const closes = days < 1
    ? new Date(Date.now() + days * 86_400_000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : new Date(Date.now() + days * 86_400_000).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  useEffect(() => {
    if (!fiat) return setFx(null);
    fetch(`/api/fx?c=${currency}`).then((r) => r.json()).then((j) => setFx(j.usdPerUnit ? j : null)).catch(() => setFx(null));
  }, [fiat, currency]);

  useEffect(() => {
    const total = usdcTotal;
    if (payWith !== "xlm" || !(total > 0)) return setQuote(null);
    const t = setTimeout(() => {
      fetch(`/api/quote?usdc=${total}`).then((r) => r.json()).then((j) => setQuote(j.xlm ? j : null)).catch(() => setQuote(null));
    }, 300);
    return () => clearTimeout(t);
  }, [payWith, usdcTotal]);

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!w.address) return w.openSignIn();
    const bounty: NewBounty = {
      title, category, prizes, days, allowAgents, currency: fiat ? (currency as NewBounty["currency"]) : undefined,
      brief: {
        sponsorName,
        description,
        requirements: deliver.split("\n").map((s) => s.trim()).filter(Boolean),
        skills: skills.split(",").map((s) => s.trim()).filter(Boolean),
        buildersOnly: buildersOnly || undefined,
      },
    };
    try {
      if (fiat && !fx) throw new Error("Waiting for Reflector's price. Try again in a moment.");
      // A 2% cushion covers the price moving between this preview and the lock.
      await w.prepare(setStep, fiat ? Math.ceil(usdcTotal * 102) / 100 : total, payWith);
      if (category === "bug") {
        // Reports are sealed to a key only this wallet can re-derive; it goes on chain with the brief.
        setStep("Sign once to create the key reports are sealed to");
        bounty.brief.sealKey = (await w.sealKey()).publicKey;
      }
      setStep("Waiting for your signature");
      const { id } = await w.post(bounty);
      setStep("Published");
      router.push(`/b/${id}`);
    } catch (err) {
      setError(err instanceof ApprovalNeeded ? null : err instanceof Error ? err.message : String(err));
      setStep(err instanceof ApprovalNeeded ? "Waiting for your co-signers" : null);
    }
  }

  // "Run again" from the sponsor dashboard: /new?again=<id> copies that bounty's brief and prizes.
  const [again, setAgain] = useState<number | null>(null);
  useEffect(() => {
    const id = Number(new URLSearchParams(window.location.search).get("again"));
    if (!Number.isInteger(id) || id < 1) return;
    fetch(`/api/bounties/${id}`).then((r) => (r.ok ? r.json() : null)).then((b) => {
      if (!b) return;
      setAgain(id);
      setTitle(b.title); setCategory(b.category); setPrizes(b.places_usdc); setAllowAgents(b.agents_allowed);
      setSponsorName(b.sponsor?.name ?? ""); setDescription(b.description ?? "");
      setDeliver((b.deliver ?? []).join("\n")); setSkills((b.skills ?? []).join(", "));
    }).catch(() => {});
  }, []);

  const useTemplate = (t: Template) => {
    setTitle(t.title); setCategory(t.category); setDescription(t.description); setDeliver(t.deliver);
    setSkills(t.skills); setPrizes(t.prizes); setDays(t.days); setAllowAgents(t.allowAgents);
  };

  return (
    <form className="post-grid" onSubmit={publish}>
      <div className="post-fields">
        {again && <p className="notice">Copied from <a className="inline-link" href={`/b/${again}`}>bounty #{again}</a>. Change anything, then publish the next round.</p>}
        <div className="templates">
          <span className="label">Start from a template</span>
          <div className="template-row">
            {TEMPLATES.map((t) => (
              <button type="button" key={t.name} className="chip" onClick={() => useTemplate(t)}>{t.name}</button>
            ))}
          </div>
        </div>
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
          <label htmlFor="currency">Prize currency</label>
          <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="USDC">USDC</option>
            {["ARS", "BRL", "MXN", "EUR", "GBP", "CAD", "CHF", "THB"].map((c) => <option key={c} value={c}>{c}, priced by Reflector</option>)}
          </select>
          {fiat && (
            <p className="muted small">
              {fx ? <>1 {currency} = {fx.usdPerUnit.toPrecision(3)} USD on Reflector&apos;s feed right now. </> : "Reading Reflector's price… "}
              The contract reads the same feed when you publish and locks the USDC equivalent.
            </p>
          )}

          <span className="label">{category === "bug" ? "Prize per severity" : "Prize places"}</span>
          {category === "bug" && <p className="muted small">One prize for the best finding at each level. Levels nobody reaches go back to you when you pay out.</p>}
          <div className="places">
            {prizes.map((p, i) => (
              <div className="place" key={i}>
                <span>{placeName(i, category === "bug")}</span>
                <input type="number" min={1} max={fiat ? 10_000_000 : 1000} step={1} required aria-label={`${placeName(i, category === "bug")} prize in ${currency}`} value={Number.isFinite(p) ? p : ""}
                  onChange={(e) => setPrizes((ps) => ps.map((x, j) => (j === i ? e.target.valueAsNumber : x)))} />
                <span className="muted">{currency}</span>
                {prizes.length > 1 && (
                  <button type="button" className="link-btn" onClick={() => setPrizes((ps) => ps.filter((_, j) => j !== i))} aria-label={`Remove ${placeName(i, category === "bug")}`}>Remove</button>
                )}
              </div>
            ))}
            {prizes.length < MAX_PLACES && (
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

          <label className="toggle">
            <input type="checkbox" checked={buildersOnly} onChange={(e) => setBuildersOnly(e.target.checked)} />
            <span>Verified builders only</span>
          </label>
          <p className="muted small">Only accounts that proved a GitHub login can enter, the same bar Stellar Passport sets for builders. Lonca checks it before building the entry.</p>

          <label htmlFor="sponsor">Sponsor name</label>
          <input id="sponsor" required maxLength={40} placeholder="Your name or your project" value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
        </fieldset>
      </div>

      <aside className="post-side">
        <div className="prize-card">
          <p className="muted small">You are locking</p>
          <div className="prize-card-top">
            <span className="prize-big">{usdcTotal.toLocaleString("en-US")}</span>
            <span className="prize-unit">USDC</span>
          </div>
          {fiat && <p className="muted small">{total.toLocaleString("en-US")} {currency} at Reflector&apos;s price</p>}
          <ol className="ranks">
            {prizes.map((p, i) => <li key={i}><span>{placeName(i, category === "bug")}{category === "bug" ? "" : " place"}</span><b>{Number.isFinite(p) ? p.toLocaleString("en-US") : 0} {currency}</b></li>)}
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
              The Stellar DEX converts it to {usdcTotal.toLocaleString("en-US")} USDC in one path payment, then the prize is locked.
            </p>
          )}
          <div className="actions">
            <button className="btn btn-gold btn-block" disabled={!!step}>
              <LockIcon /> {w.address ? `Lock ${fiat ? "about " : ""}${usdcTotal.toLocaleString("en-US")} USDC and publish` : "Sign in to publish"}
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
