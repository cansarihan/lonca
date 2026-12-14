import { loadDetail } from "./board";
import { fromUnits } from "./lonca";
import { store } from "./store";

export type WinCard = {
  id: number; title: string; sponsorName: string; rank: number; amount: number;
  address: string; name?: string; avatar?: string; agent: boolean; entries: number;
};

/** One win as the contract recorded it, with the winner's signed profile name. Null if there is no such win. */
export async function loadWin(id: number, address: string): Promise<WinCard | null> {
  if (!Number.isInteger(id) || id < 1) return null;
  const d = await loadDetail(id).catch(() => null);
  const e = d?.entries.find((x) => x.address === address);
  if (!d || !e?.win) return null;
  const p = await store.profile(address);
  return {
    id, title: d.title, sponsorName: d.sponsorName, rank: e.win.rank, amount: fromUnits(e.win.amount),
    address, name: p?.name, avatar: p?.avatar, agent: e.submission.agent, entries: d.entries.length,
  };
}

export const placeLabel = (rank: number) => (rank === 0 ? "an equal share" : `${["1st", "2nd", "3rd", "4th", "5th"][rank - 1]} place`);
