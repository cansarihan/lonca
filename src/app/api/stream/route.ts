import { loadEntry, loadEvents, type Activity } from "@/lib/server/board";
import { store } from "@/lib/server/store";
import { contractId } from "@/lib/server/lonca";

export const dynamic = "force-dynamic";

const short = (a?: string) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : "");

/** Server-sent events: one message per new contract event, checked every few seconds. */
export async function GET(req: Request) {
  const only = Number(new URL(req.url).searchParams.get("bounty")) || null;
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  const stream = new ReadableStream({
    async start(ctrl) {
      const send = (s: string) => { if (!stopped) ctrl.enqueue(enc.encode(s)); };
      const seen = new Set((await loadEvents().catch(() => [] as Activity[])).map((e) => `${e.tx}:${e.kind}:${e.who}:${e.rank}`));
      send(": connected\n\n");
      const started = Date.now();
      timer = setInterval(async () => {
        if (stopped) return;
        if (Date.now() - started > 15 * 60_000) { stopped = true; clearInterval(timer); ctrl.close(); return; }
        const all = await loadEvents().catch(() => null);
        if (!all) return send(": waiting\n\n");
        for (const e of all) {
          const k = `${e.tx}:${e.kind}:${e.who}:${e.rank}`;
          if (seen.has(k)) continue;
          seen.add(k);
          if (only && e.id !== only) continue;
          const meta = await store.bounty(contractId(), e.id);
          if (meta?.unlisted && !only) continue;
          const title = (await loadEntry(e.id).catch(() => null))?.title;
          const name = (await store.profile(e.who ?? "").catch(() => null))?.name ?? short(e.who);
          send(`data: ${JSON.stringify({ ...e, title: title ?? `Bounty #${e.id}`, name })}\n\n`);
        }
        send(": ok\n\n");
      }, 5000);
    },
    cancel() { stopped = true; clearInterval(timer); },
  });
  req.signal.addEventListener("abort", () => { stopped = true; clearInterval(timer); });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no", connection: "keep-alive" },
  });
}
