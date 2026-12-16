/** Shown the moment a link is clicked, while the next page is read from the chain. */
export default function Loading() {
  return (
    <div className="page-loading" role="status" aria-live="polite">
      <span className="page-loading-bar" />
      <img src="/mascot/run-1.png" alt="" width={64} height={93} className="page-loading-mascot" />
      <span className="sr">Loading</span>
    </div>
  );
}
