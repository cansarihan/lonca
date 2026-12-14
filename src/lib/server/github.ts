/** What GitHub says about a pull request an entry links to. Public API, no token, cached. */
import { memo } from "./memo";

export type PullInfo = { repo: string; number: number; title: string; author: string; state: "open" | "closed" | "merged"; url: string };

const PR = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/pull\/(\d+)(?:[/?#].*)?$/;

export function isPullUrl(link?: string) {
  return Boolean(link && PR.test(link));
}

export async function pullInfo(link: string): Promise<PullInfo | null> {
  const m = link.match(PR);
  if (!m) return null;
  const [, owner, repo, n] = m;
  return memo(`gh:${owner}/${repo}#${n}`, 600, async (): Promise<PullInfo | null> => {
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${n}`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "lonca", ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return {
      repo: `${owner}/${repo}`, number: Number(n), title: String(j.title ?? ""), author: String(j.user?.login ?? ""),
      state: j.merged_at ? "merged" : j.state === "open" ? "open" : "closed", url: String(j.html_url ?? link),
    };
  }).catch(() => null);
}
