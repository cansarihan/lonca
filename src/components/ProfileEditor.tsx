"use client";
import { useEffect, useRef, useState } from "react";
import { useWallet } from "./wallet";
import { Identicon } from "./bits";
import { useT } from "./LangProvider";
import type { T } from "@/lib/t";

/** Center-crop to a square and scale to 256 px, so uploads stay small whatever the camera made. */
async function toAvatar(file: File, t: T): Promise<string> {
  if (!/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(file.type) && !file.type.startsWith("image/")) throw new Error(t("Pick an image file."));
  if (file.size > 15_000_000) throw new Error(t("That image is over 15 MB."));
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  const webp = c.toDataURL("image/webp", 0.86);
  return webp.startsWith("data:image/webp") ? webp : c.toDataURL("image/jpeg", 0.86);
}

export function ProfileEditor() {
  const w = useWallet();
  const { t } = useT();
  const p = w.profile;
  const [name, setName] = useState("");
  const [bio, setBio] = useState("");
  const [links, setLinks] = useState({ x: "", github: "", site: "", passport: "" });
  const [skills, setSkills] = useState("");
  const [avatar, setAvatar] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const loaded = useRef(false);

  useEffect(() => {
    if (!p || loaded.current) return;
    loaded.current = true;
    setName(p.name ?? "");
    setBio(p.bio ?? "");
    setLinks({ x: p.links?.x ?? "", github: p.links?.github ?? "", site: p.links?.site ?? "", passport: p.links?.passport ?? "" });
    setSkills((p.skills ?? []).join(", "));
  }, [p]);

  if (!w.address) return null;
  const preview = avatar === undefined ? p?.avatarUrl : avatar ?? undefined;

  const pick = async (f?: File) => {
    if (!f) return;
    setMsg(null);
    try { setAvatar(await toAvatar(f, t)); } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : t("Couldn't read that image.") }); }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      await w.saveProfile({ name, bio, links, skills: skills.split(",").map((x) => x.trim()).filter(Boolean), avatar });
      setAvatar(undefined);
      setMsg({ ok: true, text: t("Profile saved.") });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : t("Couldn't save the profile.") });
    } finally { setBusy(false); }
  };

  const skillList = skills.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8);
  const shownLinks = ([["X", links.x], ["GitHub", links.github], [t("Website"), links.site], ["Stellar Passport", links.passport]] as const)
    .map(([k, v]) => [k, v.trim().replace(/^https?:\/\//i, "").replace(/\/$/, "")] as const)
    .filter(([, v]) => v);

  return (
    <div className="profile-layout">
      <form className="profile-form" onSubmit={save}>
        <section className="block profile-photo">
          <h2>{t("Photo")}</h2>
          <div className="photo-row">
            <Identicon address={w.address} size={96} src={preview} />
            <div className="photo-actions">
              <input ref={file} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} />
              <button type="button" className="btn btn-line btn-sm" onClick={() => file.current?.click()}>{preview ? t("Change photo") : t("Upload a photo")}</button>
              {preview && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAvatar(null)}>{t("Remove")}</button>}
              <p className="muted">{t("Square crop, shown at up to 96 px. JPEG, PNG, WebP or HEIC.")}</p>
            </div>
          </div>
        </section>

        <section className="block">
          <h2>{t("About you")}</h2>
          <label htmlFor="pf-name">{t("Display name")}</label>
          <input id="pf-name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Ayşe Yılmaz" autoComplete="name" />
          <label htmlFor="pf-bio">{t("Bio")} <span className="muted">{bio.length}/280</span></label>
          <textarea id="pf-bio" value={bio} maxLength={280} rows={4} onChange={(e) => setBio(e.target.value)} placeholder={t("What you build, what you're good at, where you are.")} />
          <label htmlFor="pf-skills">{t("Skills")} <span className="muted">{t("up to 8, separated by commas")}</span></label>
          <input id="pf-skills" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder={t("TypeScript, Soroban, Spanish, Figma")} />
        </section>

        <section className="block">
          <h2>{t("Links")}</h2>
          <label htmlFor="pf-x">X</label>
          <input id="pf-x" value={links.x} onChange={(e) => setLinks({ ...links, x: e.target.value })} placeholder={t("x.com/yourname")} inputMode="url" />
          <label htmlFor="pf-gh">GitHub</label>
          <input id="pf-gh" value={links.github} onChange={(e) => setLinks({ ...links, github: e.target.value })} placeholder={t("github.com/yourname")} inputMode="url" />
          <label htmlFor="pf-site">{t("Website")}</label>
          <input id="pf-site" value={links.site} onChange={(e) => setLinks({ ...links, site: e.target.value })} placeholder={t("yoursite.com")} inputMode="url" />
          <label htmlFor="pf-passport">Stellar Passport</label>
          <input id="pf-passport" value={links.passport} onChange={(e) => setLinks({ ...links, passport: e.target.value })} placeholder={t("Link to your builder profile on stellarpassport.xyz")} inputMode="url" />
        </section>

        <div className="profile-save">
          <button className="btn btn-gold" disabled={busy}>{busy ? t("Waiting for your signature…") : t("Save profile")}</button>
          <p className="muted">{t("Your wallet signs the change, so only this account can edit its profile. Nothing is sent to the network and there is no fee.")}</p>
          {msg && <p className={msg.ok ? "form-ok" : "form-error"} role="status">{msg.text}</p>}
        </div>
      </form>

      <aside className="profile-preview" aria-label={t("Profile preview")}>
        <p className="profile-preview-eyebrow">{t("Preview: how others see you")}</p>
        <div className="profile-preview-card">
          <div className="pv-head">
            <Identicon address={w.address} size={64} src={preview} />
            <div className="pv-who">
              <b className={name.trim() ? "pv-name" : "pv-name is-empty"}>{name.trim() || t("Your name")}</b>
              <span className="mono muted pv-addr">{`${w.address.slice(0, 6)}…${w.address.slice(-4)}`}</span>
            </div>
          </div>
          <p className={bio.trim() ? "pv-bio" : "pv-bio is-empty"}>{bio.trim() || t("Your bio shows here.")}</p>
          {skillList.length > 0 ? (
            <ul className="pv-skills">{skillList.map((x, i) => <li key={`${x}-${i}`} className="skill">{x}</li>)}</ul>
          ) : <p className="pv-hint">{t("Add skills and Lonca suggests bounties that ask for them.")}</p>}
          {shownLinks.length > 0 && (
            <ul className="pv-links">{shownLinks.map(([k, v]) => <li key={k}><span className="muted">{k}</span><span className="pv-link">{v}</span></li>)}</ul>
          )}
        </div>
        <p className="muted small">{t("Updates as you type. Nothing changes for others until you save.")}</p>
      </aside>
    </div>
  );
}
