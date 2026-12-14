import { Nav } from "@/components/Nav";
import { runChecks } from "@/lib/server/health";
import { memo } from "@/lib/server/memo";

export const dynamic = "force-dynamic";
export const metadata = { title: "Status" };

export default async function Status() {
  const checks = await memo("health", 15, runChecks);
  const down = checks.filter((c) => !c.ok).length;
  const warn = checks.filter((c) => c.ok && c.warn).length;
  return (
    <>
      <Nav />
      <main className="page judge-page">
        <header className="post-head">
          <h1>System status</h1>
          <p className={`status-head ${down ? "bad" : warn ? "warn" : "good"}`}>
            <span className="status-dot" aria-hidden />
            {down ? `${down} of ${checks.length} checks failing` : warn ? "Running, with something to watch" : "Everything Lonca depends on is answering"}
          </p>
          <p className="lede">Checked live from this server, at most every 15 seconds. Stellar testnet resets now and then; when it does, this page is the first to say so.</p>
        </header>
        <ul className="status-list">
          {checks.map((c) => (
            <li key={c.name} className={!c.ok ? "bad" : c.warn ? "warn" : "good"}>
              <span className="status-dot" aria-hidden />
              <div><strong>{c.name}</strong><p>{c.detail}</p></div>
              <span className="muted small">{c.ok ? (c.warn ? "Check" : "OK") : "Down"} · {c.ms} ms</span>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
