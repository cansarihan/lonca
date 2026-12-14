/**
 * Fetch a public web page's text for the AI review, without letting an entry's link
 * reach Lonca's own network: https only, every resolved address must be public,
 * redirects are re-checked, and the body is capped.
 */
import { lookup } from "node:dns/promises";
import net from "node:net";

const MAX = 60_000;

function isPrivate(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:");
}

export async function fetchPublicText(link: string): Promise<string | null> {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  for (let hop = 0; hop < 3; hop++) {
    if (url.protocol !== "https:" || (url.port && url.port !== "443")) return null;
    const addrs = await lookup(url.hostname, { all: true }).catch(() => []);
    if (addrs.length === 0 || addrs.some((a) => isPrivate(a.address))) return null;
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(6000), headers: { "user-agent": "LoncaReview/1.0", accept: "text/html,text/plain" } }).catch(() => null);
    if (!res) return null;
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { url = new URL(res.headers.get("location")!, url); continue; }
    if (!res.ok || !/^text\/(html|plain|markdown)/.test(res.headers.get("content-type") ?? "")) return null;
    const reader = res.body?.getReader();
    if (!reader) return null;
    let body = "";
    const dec = new TextDecoder();
    while (body.length < MAX) {
      const { done, value } = await reader.read();
      if (done) break;
      body += dec.decode(value, { stream: true });
    }
    void reader.cancel().catch(() => {});
    return body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 12_000);
  }
  return null;
}
