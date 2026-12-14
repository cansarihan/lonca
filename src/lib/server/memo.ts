/** Keep a value for `ttl` seconds per server process; concurrent callers share one load. */
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

export function memo<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl * 1000) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: Date.now(), value });
  value.catch(() => cache.delete(key));
  return value;
}
