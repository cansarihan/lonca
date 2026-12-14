// Posts the labelled GitHub issue as a Lonca bounty and comments the link back.
// Runs inside the workflow in lonca-bounty.yml; also runnable locally with a saved event.
import { readFileSync } from "node:fs";
import { Keypair, Networks, TransactionBuilder } from "@stellar/stellar-sdk";

const LONCA = process.env.LONCA_URL ?? "https://loncaapp.live";
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
const issue = event.issue;
const repo = event.repository.full_name;
const kp = Keypair.fromSecret(process.env.LONCA_SECRET);

const call = async (path, body) => {
  const r = await fetch(LONCA + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${j.error ?? r.status}`);
  return j;
};
const sign = (xdr) => { const t = TransactionBuilder.fromXDR(xdr, Networks.TESTNET); t.sign(kp); return t.toXDR(); };

const prizeLine = (issue.body ?? "").match(/^\s*prize:\s*([\d.,\s]+)/im);
const prizes = prizeLine ? prizeLine[1].split(/[,\s]+/).map(Number).filter((n) => n > 0).slice(0, 5) : [10];
// Lonca runs bounties for 3, 7, 14 or 30 days; pick the nearest.
const asked = Number((issue.body ?? "").match(/^\s*days:\s*(\d+)/im)?.[1] ?? 7);
const days = [3, 7, 14, 30].reduce((best, d) => (Math.abs(d - asked) < Math.abs(best - asked) ? d : best), 7);
const description = (issue.body ?? "").replace(/^\s*(prize|days):.*$/gim, "").trim().slice(0, 1500) || issue.title;

const bounty = {
  title: issue.title.slice(0, 80), category: "code", prizes, days, allowAgents: true,
  unlisted: process.env.LONCA_UNLISTED === "1",
  brief: {
    sponsorName: repo.slice(0, 40), sponsorUrl: issue.html_url, description,
    requirements: ["Open a pull request that resolves the issue", "Link the pull request as your entry"],
    skills: (issue.labels ?? []).map((l) => l.name).filter((n) => n !== "lonca").slice(0, 5),
  },
};

const onboard = await call("/api/account", { address: kp.publicKey(), step: "onboard" });
if (onboard.xdr) await call("/api/tx/send", { xdr: sign(onboard.xdr) });
const { xdr } = await call("/api/tx", { source: kp.publicKey(), action: { kind: "create", bounty } });
const { id } = await call("/api/tx/send", { xdr: sign(xdr), bounty });
const url = `${LONCA}/b/${id}`;
console.log("posted", url);

if (process.env.GITHUB_TOKEN) {
  const body = `This issue is a [Lonca bounty](${url}): **${prizes.reduce((a, b) => a + b, 0)} USDC** is locked in escrow on Stellar testnet.\n\nOpen a pull request that fixes it, then enter on Lonca with the PR link. Lonca shows whether your PR was merged.`;
  const r = await fetch(`https://api.github.com/repos/${repo}/issues/${issue.number}/comments`, {
    method: "POST", headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "lonca" }, body: JSON.stringify({ body }),
  });
  if (!r.ok) throw new Error(`comment: ${r.status}`);
}
