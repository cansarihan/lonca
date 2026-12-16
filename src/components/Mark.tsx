/**
 * The Lonca mark: the mascot on the green tile. `tile={false}` drops the tile, for places
 * that already sit on green (the landing page).
 */
export function Mark({ size = 28, tile = true, className }: { size?: number; tile?: boolean; className?: string }) {
  if (!tile) return <img src="/mascot/still.png" alt="" width={Math.round(size * 0.62)} height={size} className={className} aria-hidden />;
  return (
    <span className={`mark-tile${className ? ` ${className}` : ""}`} style={{ width: size, height: size, borderRadius: size * 0.28 }} aria-hidden>
      <img src="/mascot/still.png" alt="" width={Math.round(size * 0.5)} height={Math.round(size * 0.78)} />
    </span>
  );
}
