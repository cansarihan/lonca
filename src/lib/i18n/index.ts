/**
 * Turkish and Spanish tables, one file per area of the app, merged here. Keys are the exact
 * English text passed to `t(...)`.
 */
import type { Lang } from "../i18n";
import common from "./common";
import app from "./app";
import bounty from "./bounty";
import me from "./me";
import market from "./market";

type Table = Record<string, string>;
export type Area = { tr: Table; es: Table };
const AREAS: Area[] = [common, app, bounty, me, market];

export const TABLES = Object.fromEntries(
  (["tr", "es"] as const).map((l) => [l, Object.assign({}, ...AREAS.map((a) => a[l])) as Table]),
) as Record<Exclude<Lang, "en">, Table>;
