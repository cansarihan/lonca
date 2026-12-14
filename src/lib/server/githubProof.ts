/**
 * GitHub verification without OAuth: the person makes a public gist that contains their Stellar
 * address. Lonca reads it from GitHub's public API, checks the owner is at least 30 days old, and
 * binds that GitHub login to that one address. One GitHub account, one address.
 */
import { store } from "./store";

export class ProofError extends Error {}

const GIST = /^https:\/\/gist\.github\.com\/([\w-]+)\/([0-9a-f]{20,40})\/?$/i;
const gh = (path: string) => fetch(`https://api.github.com${path}`, {
  headers: { accept: "application/vnd.github+json", "user-agent": "lonca", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
  signal: AbortSignal.timeout(6000),
});

export async function verifyGist(address: string, url: string) {
  const m = url.trim().match(GIST);
  if (!m) throw new ProofError("Paste the gist's address, like https://gist.github.com/you/abc123…");
  const r = await gh(`/gists/${m[2]}`);
  if (!r.ok) throw new ProofError("GitHub couldn't find that gist. Make sure it's public.");
  const gist = await r.json();
  const login = String(gist.owner?.login ?? "");
  if (!login) throw new ProofError("That gist has no owner.");
  const text = Object.values(gist.files ?? {}).map((f) => String((f as { content?: string }).content ?? "")).join("\n");
  if (!text.includes(address)) throw new ProofError("The gist doesn't contain your Stellar address yet.");
  const u = await gh(`/users/${login}`);
  if (!u.ok) throw new ProofError("Couldn't read that GitHub account.");
  const created = Date.parse((await u.json()).created_at);
  if (!(Date.now() - created > 30 * 86_400_000)) throw new ProofError("That GitHub account is younger than 30 days.");
  const owner = await store.githubOwner(login);
  if (owner && owner !== address) throw new ProofError(`@${login} already verified another Lonca account.`);
  await store.setGithub(address, login);
  return { login };
}
