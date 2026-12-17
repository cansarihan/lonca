import type { T } from "./t";

/** `placeName` from places.ts in the visitor's language: 1st/2nd/3rd, or a bug bounty's severity. */
export function placeT(t: T, i: number, bug: boolean): string {
  const names = bug ? [t("Critical"), t("High"), t("Medium")] : [t("1st"), t("2nd"), t("3rd"), t("4th"), t("5th")];
  return names[i] ?? t("{n}th", { n: i + 1 });
}

/** `winName`: rank 0 is an equal share from settle, otherwise the 1-based place. */
export function winT(t: T, rank: number, bug: boolean): string {
  return rank === 0 ? t("Equal share") : placeT(t, rank - 1, bug);
}
