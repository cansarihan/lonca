/**
 * Keep a value for `ttl` seconds per server process; concurrent callers share one load.
 * Once a value is older than `ttl` it is still served while one fresh load runs in the
 * background (stale-while-revalidate), so no visitor waits on the chain for a cache refresh.
 * Values older than `ttl * STALE_FACTOR` are not served; that caller waits for the fresh load.
 * After a write, `forget` drops the value so the next reader always gets the new state.
 */
const STALE_FACTOR = 20;
type Entry = { at: number; value: Promise<unknown>; settled?: unknown; refreshing?: boolean };
const cache = new Map<string, Entry>();

function fresh<T>(key: string, load: () => Promise<T>): Promise<T> {
  const value = load();
  const entry: Entry = { at: Date.now(), value };
  cache.set(key, entry);
  value.then((v) => { entry.settled = v; }, () => { if (cache.get(key) === entry) cache.delete(key); });
  return value;
}

export function memo<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < ttl * 1000) return hit.value as Promise<T>;
  if (hit && "settled" in hit && age < ttl * 1000 * STALE_FACTOR) {
    if (!hit.refreshing) {
      hit.refreshing = true;
      const value = load();
      value.then(
        (v) => { if (cache.get(key) === hit) cache.set(key, { at: Date.now(), value, settled: v }); },
        () => { hit.refreshing = false; },
      );
    }
    return Promise.resolve(hit.settled as T);
  }
  return fresh(key, load);
}

/** Drop cached values whose key starts with any of `prefixes`, after a write changes them. */
export function forget(...prefixes: string[]) {
  for (const key of cache.keys()) if (prefixes.some((p) => key.startsWith(p))) cache.delete(key);
}
