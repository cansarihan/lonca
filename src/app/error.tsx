"use client";
import Link from "next/link";
import { useEffect } from "react";

/** Any page that throws lands here instead of a blank screen. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="page me-empty err-page">
      <img src="/mascot/still.png" alt="" width={70} height={100} />
      <h1>This page didn&apos;t load.</h1>
      <p className="muted">Usually the network was slow to answer. Your funds and entries are on chain and unaffected.</p>
      <div className="err-actions">
        <button type="button" className="btn btn-gold" onClick={reset}>Try again</button>
        <Link href="/app" className="btn btn-line">Back to bounties</Link>
      </div>
      {error.digest && <p className="muted small mono">Reference {error.digest}</p>}
    </main>
  );
}
