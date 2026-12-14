/** The two interlocking hooks. `lock` plays the closing motion once on load. */
export function Mark({ size = 28, color = "var(--gold)", lock = false, className }: { size?: number; color?: string; lock?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 110 110" width={size} height={size} aria-hidden className={`${lock ? "mark-lock " : ""}${className ?? ""}`}>
      <path className="hook-a" d="M12 64 C12 22 70 22 70 56" fill="none" stroke={color} strokeWidth="13" strokeLinecap="round" />
      <path className="hook-b" d="M40 54 C40 88 98 88 98 46" fill="none" stroke={color} strokeWidth="13" strokeLinecap="round" strokeOpacity=".5" />
    </svg>
  );
}

export function Wordmark({ height = 22, color = "currentColor" }: { height?: number; color?: string }) {
  return (
    <svg viewBox="0 0 242 96" height={height} aria-label="lonca" role="img">
      <path
        d="M6.5 18 V78 M28.5 61 A17 17 0 1 1 62.5 61 A17 17 0 1 1 28.5 61 M84.5 78 V44 M84.5 61 A17 17 0 0 1 118.5 61 V78 M169.52 48.98 A17 17 0 1 0 169.52 73.02 M188.5 61 A17 17 0 1 1 222.5 61 A17 17 0 1 1 188.5 61 M222.5 44 V78"
        fill="none" stroke={color} strokeWidth="13" strokeLinecap="round" strokeLinejoin="round" transform="translate(0,6)"
      />
    </svg>
  );
}
