/** Event pages: an organizer groups bounties under one page, signed by their account. */
import { store, type LoncaEvent } from "./store";
import { SignedError } from "./signed";

export const EVENT_PURPOSE = "lonca:event";
export type EventInput = { slug?: string; name?: string; tagline?: string; description?: string; url?: string; bounties?: number[] };

export function cleanEvent(e: EventInput) {
  const slug = String(e.slug ?? "").trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(slug)) throw new SignedError("The address needs 3 to 40 lowercase letters, numbers or dashes.");
  const name = String(e.name ?? "").trim();
  if (name.length < 3 || name.length > 80) throw new SignedError("Give the event a name of 3 to 80 characters.");
  const tagline = String(e.tagline ?? "").trim().slice(0, 140);
  const description = String(e.description ?? "").trim().slice(0, 2000);
  const url = e.url ? String(e.url).trim() : undefined;
  if (url && !/^https:\/\/[^\s]+$/.test(url)) throw new SignedError("The event link needs to start with https://.");
  const bounties = [...new Set((e.bounties ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 30);
  if (bounties.length === 0) throw new SignedError("Pick at least one bounty.");
  return { slug, name, tagline, description, url, bounties };
}

/** Save a signed event. A slug belongs to whoever created it first. */
export async function saveEvent(address: string, value: ReturnType<typeof cleanEvent>) {
  const existing = await store.event(value.slug);
  if (existing && existing.organizer !== address) throw new SignedError("That address is taken by another organizer.");
  const e: LoncaEvent = { ...value, organizer: address, created: existing?.created ?? new Date().toISOString() };
  await store.setEvent(e);
  return e;
}

