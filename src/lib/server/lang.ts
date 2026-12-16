import { cookies } from "next/headers";
import { DICT, isLang, type Lang } from "../i18n";

/** The visitor's language from the `lang` cookie; English when unset. */
export async function lang(): Promise<Lang> {
  const v = (await cookies()).get("lang")?.value;
  return isLang(v) ? v : "en";
}
export const dict = async () => DICT[await lang()];
