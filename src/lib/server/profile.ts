/**
 * Profiles: a name, a bio, a few links and a picture per address.
 * The owner proves the edit by signing a transaction that is never submitted:
 * one manageData op whose value is the sha256 of exactly what they are saving.
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { Account, Keypair, Networks, Operation, TransactionBuilder, type Transaction } from "@stellar/stellar-sdk";
import { store, type Profile } from "./store";

export const PROOF_KEY = "lonca:profile";
const DIR = path.join(process.cwd(), "data", "avatars");
const MAX_AVATAR = 150_000;

export type ProfileInput = { name?: string; bio?: string; links?: Profile["links"]; skills?: string[]; avatar?: string | null };
export class ProfileError extends Error {}

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();

function cleanLink(v: unknown, host?: RegExp): string | undefined {
  const s = String(v ?? "").trim().slice(0, 200);
  if (!s) return undefined;
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { throw new ProfileError("One of the links isn't a web address."); }
  if (u.protocol !== "https:") throw new ProfileError("Links must use https.");
  if (host && !host.test(u.hostname)) throw new ProfileError(`That link should be on ${host.source.replace(/\\|\^|\$|\(|\)|\?/g, "").split("|")[0]}.`);
  return u.toString();
}

/** Bound and normalise what someone wants to save. `avatar` is a data URL, null to remove, undefined to keep. */
export function cleanProfile(p: ProfileInput) {
  const name = String(p.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || undefined;
  const bio = String(p.bio ?? "").trim().slice(0, 280) || undefined;
  const links = {
    x: cleanLink(p.links?.x, /^(www\.)?(x|twitter)\.com$/),
    github: cleanLink(p.links?.github, /^(www\.)?github\.com$/),
    site: cleanLink(p.links?.site),
    passport: cleanLink(p.links?.passport, /^([a-z0-9-]+\.)?stellarpassport\.xyz$/),
  };
  const skills = [...new Set((Array.isArray(p.skills) ? p.skills : []).map((x) => String(x).replace(/\s+/g, " ").trim().slice(0, 24)).filter(Boolean))].slice(0, 8);
  let image: Buffer | null | undefined;
  if (p.avatar === null) image = null;
  else if (p.avatar) {
    const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(p.avatar);
    if (!m) throw new ProfileError("The picture must be a JPEG, PNG or WebP.");
    image = Buffer.from(m[2], "base64");
    if (image.length > MAX_AVATAR) throw new ProfileError("The picture is too large.");
    const magic = image.subarray(0, 12).toString("hex");
    const ok = magic.startsWith("ffd8ff") || magic.startsWith("89504e47") || (magic.startsWith("52494646") && magic.endsWith("57454250"));
    if (!ok) throw new ProfileError("That file isn't an image.");
  }
  return { name, bio, links, skills, image };
}

/** What the owner signs: name, bio, links and the picture's hash (or "keep"/"none"). */
export function profileDigest(c: ReturnType<typeof cleanProfile>) {
  const pic = c.image === undefined ? "keep" : c.image === null ? "none" : sha(c.image).toString("hex");
  return sha(JSON.stringify({ name: c.name ?? "", bio: c.bio ?? "", links: c.links, skills: c.skills, pic }));
}

/** The unsigned proof a wallet signs. Never submitted, so the sequence doesn't matter. */
export function proofTx(address: string, digest: Buffer, purpose = PROOF_KEY) {
  return new TransactionBuilder(new Account(address, "0"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.manageData({ name: purpose, value: digest }))
    .setTimeout(300)
    .build();
}

/** Check a signed proof: right account, one manageData op carrying this digest, still in its time window. */
export function verifyProof(xdr: string, address: string, digest: Buffer, purpose = PROOF_KEY) {
  let tx: Transaction;
  try { tx = TransactionBuilder.fromXDR(xdr, Networks.TESTNET) as Transaction; } catch { throw new ProfileError("The signature couldn't be read."); }
  const op = tx.operations[0];
  const now = Date.now() / 1000;
  if (tx.source !== address || tx.operations.length !== 1 || op.type !== "manageData" || op.name !== purpose
    || !op.value || !Buffer.from(op.value).equals(digest)) throw new ProfileError("The signed change doesn't match what was sent.");
  if (!tx.timeBounds || Number(tx.timeBounds.maxTime) < now || Number(tx.timeBounds.minTime) > now + 60) throw new ProfileError("That signature has expired. Save again.");
  const kp = Keypair.fromPublicKey(address);
  // DecoratedSignature XDR: 4-byte hint, then a length-prefixed signature.
  const ok = tx.signatures.some((s) => {
    const raw = Buffer.from(s.toXDR());
    return raw.subarray(0, 4).equals(kp.signatureHint()) && kp.verify(tx.hash(), raw.subarray(8, 8 + raw.readUInt32BE(4)));
  });
  if (!ok) throw new ProfileError("This change wasn't signed by the account.");
}

export async function saveProfile(address: string, input: ProfileInput, signedXdr: string) {
  const c = cleanProfile(input);
  verifyProof(signedXdr, address, profileDigest(c));
  return writeProfile(address, c);
}

/** An admin's edit: same checks on the content, no owner signature. */
export async function adminSaveProfile(address: string, input: ProfileInput) {
  return writeProfile(address, cleanProfile(input));
}

/** Remove everything Lonca keeps about an account off chain: profile, picture, GitHub link, agent card. */
export async function deleteProfile(address: string) {
  await fs.rm(path.join(DIR, `${address}.img`), { force: true });
  await store.update((db) => {
    delete db.profiles?.[address];
    delete db.github?.[address];
    delete db.agents?.[address];
  });
}

async function writeProfile(address: string, c: ReturnType<typeof cleanProfile>) {
  const prev = await store.profile(address);
  let avatar = prev?.avatar;
  if (c.image === null) {
    avatar = undefined;
    await fs.rm(path.join(DIR, `${address}.img`), { force: true });
  } else if (c.image) {
    await fs.mkdir(DIR, { recursive: true });
    await fs.writeFile(path.join(DIR, `${address}.img`), c.image);
    avatar = sha(c.image).toString("hex").slice(0, 16);
  }
  const links = Object.fromEntries(Object.entries(c.links).filter(([, v]) => v)) as Profile["links"];
  const profile: Profile = { name: c.name, bio: c.bio, links: Object.keys(links ?? {}).length ? links : undefined, skills: c.skills.length ? c.skills : undefined, avatar, updated: new Date().toISOString() };
  await store.setProfile(address, profile);
  return profile;
}

export async function readAvatar(address: string) {
  const b = await fs.readFile(path.join(DIR, `${address}.img`)).catch(() => null);
  if (!b) return null;
  const type = b[0] === 0xff ? "image/jpeg" : b[0] === 0x89 ? "image/png" : "image/webp";
  return { body: b, type };
}

/** Public face of a profile: what pages render. */
export type Face = { name?: string; avatar?: string };
export const avatarUrl = (address: string, p?: Profile) => (p?.avatar ? `/api/avatar/${address}?v=${p.avatar}` : undefined);
export async function faces(): Promise<Record<string, Face>> {
  const all = await store.profiles();
  return Object.fromEntries(Object.entries(all).map(([a, p]) => [a, { name: p.name, avatar: avatarUrl(a, p) }]));
}
