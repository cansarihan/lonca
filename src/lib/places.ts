/** Prize places: 1st/2nd/3rd, or severity tiers on a bug bounty (critical pays most). */
export const MAX_PLACES = 3;
const RANKS = ["1st", "2nd", "3rd"];
const TIERS = ["Critical", "High", "Medium"];

export function placeName(i: number, bug: boolean): string {
  return (bug ? TIERS : RANKS)[i] ?? `${i + 1}th`;
}

/** A payout's label: rank 0 is an equal share from settle, otherwise the 1-based place. */
export function winName(rank: number, bug: boolean): string {
  return rank === 0 ? "Equal share" : placeName(rank - 1, bug);
}
