"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useWallet } from "./wallet";
import { VerifyGitHub } from "./MyAccount";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

/** Saved in English on the profile; shown in the visitor's language. */
const SKILLS = ["Code", "Design", "Writing", "Video", "Translation", "Security", "Soroban", "Community"] as const;
const skillLabel = (t: T, s: (typeof SKILLS)[number]) => ({
  Code: t("Code"), Design: t("Design"), Writing: t("Writing"), Video: t("Video"),
  Translation: t("Translation"), Security: t("Security"), Soroban: "Soroban", Community: t("Community"),
})[s];

/** Three steps for a new member: wallet, builder check, profile. Each one can be done later. */
export function Welcome() {
  const w = useWallet();
  const router = useRouter();
  const { t } = useT();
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
        <p className="muted">{t("Step {n} of {m}", { n: step, m: 3 })}</p>

        {step === 1 && (
          <>
            <h1>{t("Connect your wallet")}</h1>
            <p className="muted">{t("Lonca only sees your address. Anything that moves money asks your wallet for a separate yes.")}</p>
            <button type="button" className="btn btn-gold btn-block" onClick={w.openSignIn}>{t("Choose a wallet")}</button>
            <p className="muted small">{t("Google, a passkey, Freighter, or an instant testnet wallet. No wallet yet?")} <a className="inline-link" href="https://www.freighter.app" target="_blank" rel="noreferrer">{t("Get Freighter")}</a>{t(", or take the instant one.")}</p>
          </>
        )}

        {step === 2 && (
          <>
            <h1>{t("Show you're a builder")}</h1>
            <p className="muted">{t("Some bounties and the Square's points are for verified builders, so one person can't farm them with many accounts. Lonca checks a public gist on your GitHub; nothing else about you comes to Lonca.")}</p>
            <ul className="welcome-list">
              <li>{t("Enter bounties marked \"Verified builders\"")}</li>
              <li>{t("Earn points on the Square")}</li>
              <li>{t("A verified mark on your profile")}</li>
            </ul>
            {w.address && <VerifyGitHub address={w.address} />}
            <p className="muted small">{t("Have a Stellar Passport? Add its link in the next step's profile page later; it shows on your profile.")}</p>
            <button type="button" className="btn btn-gold btn-block" onClick={() => setStep(3)}>{t("Continue")}</button>
            <button type="button" className="welcome-skip" onClick={() => setStep(3)}>{t("Skip for now")}</button>
          </>
        )}

        {step === 3 && (
          <form onSubmit={save}>
            <h1>{t("Set up your profile")}</h1>
            <label className="welcome-field">{t("Display name")}
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required placeholder="Ayşe Yılmaz" />
            </label>
            <fieldset className="welcome-skills">
              <legend>{t("What kind of work do you do?")}</legend>
              <div>{SKILLS.map((s) => {
                const on = skills.includes(s);
                return <button type="button" key={s} aria-pressed={on} onClick={() => setSkills(on ? skills.filter((x) => x !== s) : [...skills, s].slice(0, 8))}>{skillLabel(t, s)}</button>;
              })}</div>
              <p className="muted small">{t("We use these to suggest bounties and to tell you when one fits.")}</p>
            </fieldset>
            <button className="btn btn-gold btn-block" disabled={busy || !name.trim()}>{busy ? t("Signing…") : t("Save and see the bounties")}</button>
            {error && <p className="form-error" role="alert">{error}</p>}
            <p className="muted small">{t("Your wallet signs the profile. It isn't a payment and costs no fee.")}</p>
            <button type="button" className="welcome-skip" onClick={() => setStep(2)}>{t("Back")}</button>
          </form>
        )}
      </section>
      <p className="welcome-foot">{t("Lonca will never ask for your secret key or recovery words.")}</p>
    </main>
  );
}
