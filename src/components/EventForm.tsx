"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useWallet } from "./wallet";
import { useT } from "./LangProvider";

type Option = { id: number; title: string; sponsor: string; total: number };

export function EventForm({ options }: { options: Option[] }) {
  const w = useWallet();
  const { t, f } = useT();
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [tagline, setTagline] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auto = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!w.address) return w.openSignIn();
    setBusy(true); setError(null);
    try {
      const saved = await w.signedPost<{ slug: string }>("/api/events", { event: { slug: slug || auto, name, tagline, description, url: url || undefined, bounties: picked } });
      router.push(`/e/${saved.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <form className="block event-form" onSubmit={submit}>
      <label htmlFor="ev-name">{t("Name")}</label>
      <input id="ev-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Build Your Bridge on Lonca" required />
      <label htmlFor="ev-slug">{t("Address")}</label>
      <div className="slug-row"><span className="muted">loncaapp.live/e/</span><input id="ev-slug" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder={auto || "build-your-bridge"} /></div>
      <label htmlFor="ev-tag">{t("One line")}</label>
      <input id="ev-tag" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={140} placeholder={t("Bounties for builders across LatAm, Türkiye and APAC")} />
      <label htmlFor="ev-desc">{t("About")}</label>
      <textarea id="ev-desc" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
      <label htmlFor="ev-url">{t("Link (optional)")}</label>
      <input id="ev-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
      <fieldset>
        <legend>{t("Bounties")}</legend>
        {options.length === 0 && <p className="muted small">{t("There are no open bounties to add yet.")}</p>}
        {options.map((o) => (
          <label key={o.id} className="pick">
            <input type="checkbox" checked={picked.includes(o.id)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, o.id] : p.filter((x) => x !== o.id)))} />
            <span><strong>{o.title}</strong><span className="muted small"> · {o.sponsor} · {f.usd(o.total)} USDC</span></span>
          </label>
        ))}
      </fieldset>
      <button className="btn btn-gold btn-block" disabled={busy || !name || picked.length === 0}>{!w.address ? t("Sign in to create") : busy ? t("Waiting for your signature…") : t("Sign and create the event")}</button>
      {error && <p className="form-error" role="alert">{error}</p>}
      <p className="muted small">{t("Signing doesn't send a transaction or cost anything; it proves the page is yours.")}</p>
    </form>
  );
}
