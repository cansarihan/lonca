"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { VerifyGitHub } from "./MyAccount";

const SKILLS = ["Code", "Design", "Writing", "Video", "Translation", "Security", "Soroban", "Community"];

/** Three steps for a new member: wallet, builder check, profile. Each one can be done later. */
export function Welcome() {
  const w = useWallet();
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [name, setName] = useState("");
  const [skills, setSkills] = useState<string[]>(["Code"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (w.address && step === 1) setStep(2); if (!w.address) setStep(1); }, [w.address, step]);
  useEffect(() => {
    if (w.profile?.name) setName((n) => n || w.profile!.name!);
    if (w.profile?.skills?.length) setSkills(w.profile.skills);
  }, [w.profile]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const p = w.profile;
      await w.saveProfile({
        name: name.trim(), bio: p?.bio ?? "",
        links: { x: p?.links?.x ?? "", github: p?.links?.github ?? "", site: p?.links?.site ?? "", passport: p?.links?.passport ?? "" },
        skills,
      });
      router.push("/app");
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  }

  return (
    <main className="welcome">
      <Link href="/" className="welcome-brand"><img src="/mascot/still.png" alt="" width={22} height={31} /> Lonca</Link>
      <section className="welcome-card">
        <div className="welcome-bars" aria-hidden>{[1, 2, 3].map((n) => <span key={n} className={n <= step ? "on" : ""} />)}</div>
        <p className="muted">Step {step} of 3</p>

        {step === 1 && (
          <>
            <h1>Connect your wallet</h1>
            <p className="muted">Lonca only sees your address. Anything that moves money asks your wallet for a separate yes.</p>
            <button type="button" className="btn btn-gold btn-block" onClick={w.openSignIn}>Choose a wallet</button>
            <p className="muted small">Google, a passkey, Freighter, or an instant testnet wallet. No wallet yet? <a className="inline-link" href="https://www.freighter.app" target="_blank" rel="noreferrer">Get Freighter</a>, or take the instant one.</p>
          </>
        )}

        {step === 2 && (
          <>
            <h1>Show you&apos;re a builder</h1>
            <p className="muted">Some bounties and the Square&apos;s points are for verified builders, so one person can&apos;t farm them with many accounts. Lonca checks a public gist on your GitHub; nothing else about you comes to Lonca.</p>
            <ul className="welcome-list">
              <li>Enter bounties marked &quot;Verified builders&quot;</li>
              <li>Earn points on the Square</li>
              <li>A verified mark on your profile</li>
            </ul>
            {w.address && <VerifyGitHub address={w.address} />}
            <p className="muted small">Have a Stellar Passport? Add its link in the next step&apos;s profile page later; it shows on your profile.</p>
            <button type="button" className="btn btn-gold btn-block" onClick={() => setStep(3)}>Continue</button>
            <button type="button" className="welcome-skip" onClick={() => setStep(3)}>Skip for now</button>
          </>
        )}

        {step === 3 && (
          <form onSubmit={save}>
            <h1>Set up your profile</h1>
            <label className="welcome-field">Display name
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="Ayşe Yılmaz" />
            </label>
            <fieldset className="welcome-skills">
              <legend>What kind of work do you do?</legend>
              <div>{SKILLS.map((s) => {
                const on = skills.includes(s);
                return <button type="button" key={s} aria-pressed={on} onClick={() => setSkills(on ? skills.filter((x) => x !== s) : [...skills, s].slice(0, 8))}>{s}</button>;
              })}</div>
              <p className="muted small">We use these to suggest bounties and to tell you when one fits.</p>
            </fieldset>
            <button className="btn btn-gold btn-block" disabled={busy || !name.trim()}>{busy ? "Signing…" : "Save and see the bounties"}</button>
            {error && <p className="form-error" role="alert">{error}</p>}
            <p className="muted small">Your wallet signs the profile. It isn&apos;t a payment and costs no fee.</p>
            <button type="button" className="welcome-skip" onClick={() => setStep(2)}>Back</button>
          </form>
        )}
      </section>
      <p className="welcome-foot">Lonca will never ask for your secret key or recovery words.</p>
    </main>
  );
}
