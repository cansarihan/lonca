"use client";
import { MAX_PLACES, placeName } from "@/lib/places";
import { DISPLAY_ONLY, PRIZE_CURRENCIES } from "@/lib/currencies";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet, ApprovalNeeded, type NewBounty } from "./wallet";
import { AgentIcon, LockIcon } from "./bits";
import { rich } from "./SquareBoard";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

const CATEGORIES = (t: T): { value: NewBounty["category"]; label: string; hint: string }[] => [
  { value: "content", label: t("Content"), hint: t("Threads, articles, videos, translations") },
  { value: "design", label: t("Design"), hint: t("Illustration, UI, brand assets") },
  { value: "code", label: t("Code"), hint: t("Features, fixes, integrations") },
  { value: "bug", label: t("Bug bounty"), hint: t("Reports are sealed to your key; only you can read them") },
];
const DURATIONS = (t: T): { days: number; label: string }[] => [
  { days: 10 / 1440, label: t("10 min (demo)") }, ...[3, 7, 14, 30].map((n) => ({ days: n, label: t("{n} days", { n }) })),
];

type Template = { name: string; title: string; category: NewBounty["category"]; description: string; deliver: string; skills: string; prizes: number[]; days: number; allowAgents: boolean };
/** Briefs that tend to get good entries, to edit rather than write from scratch. */
const TEMPLATES = (t: T): Template[] => [
  {
    name: t("Translation"), category: "content", prizes: [30, 15], days: 7, allowAgents: true,
    title: t("Translate our docs into Spanish and Turkish"),
    description: t("Translate the getting-started guide (about 1,200 words) so builders in Latin America and Türkiye can follow it. Keep code and product names in English. A native speaker will review the best entries."),
    deliver: t("A pull request or a Google Doc with the translation\nOne language per entry is fine\nA short note on terms you chose to leave in English"),
    skills: t("Spanish, Turkish, Technical writing"),
  },
  {
    name: t("Design"), category: "design", prizes: [40, 20, 10], days: 14, allowAgents: false,
    title: t("Design a sticker sheet for our next meetup"),
    description: t("Six stickers that work at 5 cm, printed on white vinyl. Use our colours and logo; playful is good, cluttered is not. We print the winning sheet for the next meetup."),
    deliver: t("SVG or PDF files, one per sticker\nA preview of the full sheet\nOriginal work only"),
    skills: t("Illustration, Print"),
  },
  {
    name: t("Bug bounty"), category: "bug", prizes: [150, 75, 25], days: 30, allowAgents: true,
    title: t("Find a bug in our Soroban contract"),
    description: t("Look for ways to move funds the rules don't allow, lock funds forever, or make a call fail for everyone. Reports stay private: only their hash is public, which proves who found it first."),
    deliver: t("Steps to reproduce on testnet\nWhat an attacker gains\nA suggested fix if you have one"),
    skills: t("Rust, Soroban, Security"),
  },
  {
    name: t("Thread"), category: "content", prizes: [15, 8, 4], days: 7, allowAgents: true,
    title: t("Write a thread explaining what we built"),
    description: t("Explain our project to someone who has never used Stellar: what problem it solves, how it works, and one thing that surprised you. Plain language, no hype."),
    deliver: t("A thread on X or Bluesky, 6 to 12 posts\nAt least one screenshot or diagram"),
    skills: t("Writing, Stellar"),
  },
  {
    name: t("Code fix"), category: "code", prizes: [50], days: 7, allowAgents: true,
    title: t("Fix an open issue in our repo"),
    description: t("Pick the issue linked below, fix it with a test, and open a pull request. The first PR that is merged wins."),
    deliver: t("A pull request with a test\nA one-paragraph summary of the change"),
    skills: t("TypeScript, Testing"),
  },
];

export function PostForm() {
  const w = useWallet();
  const { t, f } = useT();
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<NewBounty["category"]>("content");
  const [sponsorName, setSponsorName] = useState("");
  const [description, setDescription] = useState("");
  const [deliver, setDeliver] = useState("");
  const [skills, setSkills] = useState("");
  const [prizes, setPrizes] = useState<number[]>([10, 5]);
  const [days, setDays] = useState(7);
  // The 10-minute window is for demos (judge mode, recordings): only offered with ?demo=1.
  const [demo, setDemo] = useState(false);
  useEffect(() => { setDemo(new URLSearchParams(window.location.search).has("demo")); }, []);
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
  const closeAt = Date.now() / 1000 + days * 86_400;
  const closes = days < 1 ? f.date(closeAt, { hour: "2-digit", minute: "2-digit" }) : f.date(closeAt);
  const place = (i: number) => t(placeName(i, category === "bug"));
  const rate = fx ? Number(fx.usdPerUnit.toPrecision(3)) : 0;

  useEffect(() => {
    if (!fiat) return setFx(null);
    fetch(`/api/fx?c=${currency}`).then((r) => r.json()).then((j) => setFx(j.usdPerUnit ? j : null)).catch(() => setFx(null));
  }, [fiat, currency]);

  useEffect(() => {
    const total = usdcTotal;
    if (payWith !== "xlm" || !(total > 0)) return setQuote(null);
    const timer = setTimeout(() => {
      fetch(`/api/quote?usdc=${total}`).then((r) => r.json()).then((j) => setQuote(j.xlm ? j : null)).catch(() => setQuote(null));
    }, 300);
    return () => clearTimeout(timer);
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
      if (fiat && !fx) throw new Error(t("Waiting for Reflector's price. Try again in a moment."));
      // A 2% cushion covers the price moving between this preview and the lock.
      await w.prepare(setStep, fiat ? Math.ceil(usdcTotal * 102) / 100 : total, payWith);
      if (category === "bug") {
        // Reports are sealed to a key only this wallet can re-derive; it goes on chain with the brief.
        setStep(t("Sign once to create the key reports are sealed to"));
        bounty.brief.sealKey = (await w.sealKey()).publicKey;
      }
      setStep(t("Waiting for your signature"));
      const { id } = await w.post(bounty);
      setStep(t("Published"));
      router.push(`/b/${id}`);
    } catch (err) {
      setError(err instanceof ApprovalNeeded ? null : err instanceof Error ? err.message : String(err));
      setStep(err instanceof ApprovalNeeded ? t("Waiting for your co-signers") : null);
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

  const useTemplate = (tp: Template) => {
    setTitle(tp.title); setCategory(tp.category); setDescription(tp.description); setDeliver(tp.deliver);
    setSkills(tp.skills); setPrizes(tp.prizes); setDays(tp.days); setAllowAgents(tp.allowAgents);
  };

  return (
    <form className="post-grid" onSubmit={publish}>
      <div className="post-fields">
        {again && <p className="notice">{rich(t("Copied from {link}. Change anything, then publish the next round."), { link: <a className="inline-link" href={`/b/${again}`}>{t("bounty #{id}", { id: again })}</a> })}</p>}
        <div className="templates">
          <span className="label">{t("Start from a template")}</span>
          <div className="template-row">
            {TEMPLATES(t).map((tp) => (
              <button type="button" key={tp.name} className="chip" onClick={() => useTemplate(tp)}>{tp.name}</button>
            ))}
          </div>
        </div>
        <fieldset>
          <legend>{t("The task")}</legend>
          <label htmlFor="title">{t("Title")}</label>
          <input id="title" required minLength={8} maxLength={90} placeholder={t("Write a thread on how Soroban storage TTL works")}
            value={title} onChange={(e) => setTitle(e.target.value)} />

          <span className="label">{t("Category")}</span>
          <div className="cats" role="radiogroup" aria-label={t("Category")}>
            {CATEGORIES(t).map((c) => (
              <button type="button" key={c.value} role="radio" aria-checked={category === c.value}
                className={`cat${category === c.value ? " cat-on" : ""}`} onClick={() => setCategory(c.value)}>
                <strong>{c.label}</strong><span>{c.hint}</span>
              </button>
            ))}
          </div>

          <label htmlFor="desc">{t("What should people do?")}</label>
          <textarea id="desc" required minLength={20} maxLength={2000} rows={4} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder={t("Who it is for, what a great entry looks like, anything to avoid.")} />

          <label htmlFor="deliver">{t("What to deliver")} <span className="muted">{t("(one per line)")}</span></label>
          <textarea id="deliver" rows={3} value={deliver} onChange={(e) => setDeliver(e.target.value)} placeholder={t("A thread of 6 to 12 posts\nEnglish or Spanish")} />

          <label htmlFor="skills">{t("Skills")} <span className="muted">{t("(comma separated)")}</span></label>
          <input id="skills" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder={t("Writing, Soroban")} />
        </fieldset>

        <fieldset>
          <legend>{t("Prize and timing")}</legend>
          <label htmlFor="currency">{t("Prize currency")}</label>
          <select id="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            <option value="USDC">USDC</option>
            {PRIZE_CURRENCIES.map((c) => <option key={c} value={c}>{t("{cur}, priced by Reflector", { cur: c })}</option>)}
          </select>
          {!fiat && <p className="muted small">{t("{list} are shown on the board but can't fix a prize: Reflector has no on-chain price for them.", { list: DISPLAY_ONLY.join(", ") })}</p>}
          {fiat && (
            <p className="muted small">
              {fx ? <>{t("1 {cur} = {rate} USD on Reflector's feed right now.", { cur: currency, rate: f.exact(rate) ?? f.num(rate) })} </> : <>{t("Reading Reflector's price…")} </>}
              {t("The contract reads the same feed when you publish and locks the USDC equivalent.")}
            </p>
          )}

          <span className="label">{category === "bug" ? t("Prize per severity") : t("Prize places")}</span>
          {category === "bug" && <p className="muted small">{t("One prize for the best finding at each level. Levels nobody reaches go back to you when you pay out.")}</p>}
          <div className="places">
            {prizes.map((p, i) => (
              <div className="place" key={i}>
                <span className="place-name">{place(i)}</span>
                <input type="number" min={1} max={fiat ? 10_000_000 : 1000} step={1} required aria-label={t("{place} prize in {cur}", { place: place(i), cur: currency })} value={Number.isFinite(p) ? p : ""}
                  onChange={(e) => setPrizes((ps) => ps.map((x, j) => (j === i ? e.target.valueAsNumber : x)))} />
                <span className="muted">{currency}</span>
                {prizes.length > 1 && (
                  <button type="button" className="link-btn" onClick={() => setPrizes((ps) => ps.filter((_, j) => j !== i))} aria-label={t("Remove {place}", { place: place(i) })}>{t("Remove")}</button>
                )}
              </div>
            ))}
            {prizes.length < MAX_PLACES && (
              <button type="button" className="btn btn-line btn-sm" onClick={() => setPrizes((ps) => [...ps, Math.max(1, Math.floor((ps.at(-1) ?? 2) / 2))])}>
                {t("Add a place")}
              </button>
            )}
          </div>

          <span className="label">{t("Entries stay open for")}</span>
          <div className="seg" role="radiogroup" aria-label={t("Entries stay open for")}>
            {DURATIONS(t).filter((d) => demo || d.days >= 1).map((d) => (
              <button type="button" key={d.label} role="radio" aria-checked={days === d.days} className={days === d.days ? "seg-on" : undefined} onClick={() => setDays(d.days)}>
                {d.label}
              </button>
            ))}
          </div>

          <label className="toggle">
            <input type="checkbox" checked={allowAgents} onChange={(e) => setAllowAgents(e.target.checked)} />
            <span><AgentIcon /> {t("Open to AI agents")}</span>
          </label>
          <p className="muted small">{t("If you turn this off, the contract refuses entries flagged as an agent's.")}</p>

          <label className="toggle">
            <input type="checkbox" checked={buildersOnly} onChange={(e) => setBuildersOnly(e.target.checked)} />
            <span>{t("Verified builders only")}</span>
          </label>
          <p className="muted small">{t("Only accounts that proved a GitHub login can enter, the same bar Stellar Passport sets for builders. Lonca checks it before building the entry.")}</p>

          <label htmlFor="sponsor">{t("Sponsor name")}</label>
          <input id="sponsor" required maxLength={40} placeholder={t("Your name or your project")} value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
        </fieldset>
      </div>

      <aside className="post-side">
        <div className="prize-card">
          <p className="muted small">{t("You are locking")}</p>
          <div className="prize-card-top">
            <span className="prize-big" title={f.exact(usdcTotal)}>{f.usd(usdcTotal)}</span>
            <span className="prize-unit">USDC</span>
          </div>
          {fiat && <p className="muted small">{t("{amount} {cur} at Reflector's price", { amount: f.usd(total), cur: currency })}</p>}
          <ol className="ranks">
            {prizes.map((p, i) => <li key={i}><span>{category === "bug" ? place(i) : t("{place} place", { place: place(i) })}</span><b>{Number.isFinite(p) ? f.usd(p) : 0} {currency}</b></li>)}
          </ol>
          <dl className="facts">
            <div><dt>{t("Entries close")}</dt><dd>{closes}</dd></div>
            <div><dt>{t("You pick winners within")}</dt><dd>{t("7 days of the close")}</dd></div>
            <div><dt>{t("If you don't")}</dt><dd>{t("Anyone can split the prize between valid entries")}</dd></div>
            <div><dt>{t("Places nobody wins")}</dt><dd>{t("Come back to you")}</dd></div>
          </dl>
          <span className="label">{t("Pay with")}</span>
          <div className="seg" role="radiogroup" aria-label={t("Pay with")}>
            <button type="button" role="radio" aria-checked={payWith === "usdc"} className={payWith === "usdc" ? "seg-on" : undefined} onClick={() => setPayWith("usdc")}>USDC</button>
            <button type="button" role="radio" aria-checked={payWith === "xlm"} className={payWith === "xlm" ? "seg-on" : undefined} onClick={() => setPayWith("xlm")}>XLM</button>
          </div>
          {payWith === "xlm" && (
            <p className="muted small">
              {quote ? <>{rich(t("About {amount} right now."), { amount: <b>{f.usd(quote.xlm)} XLM</b> })} </> : <>{t("Getting a DEX price…")} </>}
              {t("The Stellar DEX converts it to {amount} USDC in one path payment, then the prize is locked.", { amount: f.usd(usdcTotal) })}
            </p>
          )}
          <div className="actions">
            <button className="btn btn-gold btn-block" disabled={!!step}>
              <LockIcon /> {w.address ? (fiat ? t("Lock about {amount} USDC and publish", { amount: f.usd(usdcTotal) }) : t("Lock {amount} USDC and publish", { amount: f.usd(usdcTotal) })) : t("Sign in to publish")}
            </button>
            {step && <p className="status" role="status"><span className="spinner" aria-hidden /> {t(step)}…</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <p className="muted small">{t("Testnet: if your account is short, it gets 30 test USDC (or 200 test XLM) once. Trustless Work keeps 0.3% of what is paid out.")}</p>
          </div>
        </div>
      </aside>
    </form>
  );
}
