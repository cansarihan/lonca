import { existsSync } from "node:fs";
import path from "node:path";

/** The guild mascot, if its art is in public/mascot. Without it, the Lonca mark stands in. */
export function mascot() {
  const find = (name: string) => ["png", "webp", "svg"].map((e) => `${name}.${e}`).find((f) => existsSync(path.join(process.cwd(), "public", "mascot", f)));
  const still = find("still");
  const run = ["run-1", "run-2", "run-3"].map(find);
  return {
    still: still ? `/mascot/${still}` : undefined,
    run: run.every(Boolean) ? run.map((f) => `/mascot/${f}`) : undefined,
  };
}
