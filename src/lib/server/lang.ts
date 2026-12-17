import { cookies } from "next/headers";
import { DICT, isLang, type Lang } from "../i18n";
import { makeFormat, makeT } from "../t";

/** The visitor's language from the `lang` cookie; English when unset. */
export async function lang(): Promise<Lang> {
  const v = (await cookies()).get("lang")?.value;
  return isLang(v) ? v : "en";
}
export const dict = async () => DICT[await lang()];

/** Translator and formatters for a server component: `const { t, f } = await i18n();` */
export async function i18n() {
  const l = await lang();
  return { lang: l, t: makeT(l), f: makeFormat(l) };
}
