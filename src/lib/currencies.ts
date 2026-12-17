/**
 * The local currencies Lonca shows, in one list. A prize can be set in a currency only when
 * Reflector publishes its price on chain (`prize: true`); the others are shown at Gaian's
 * payout rate on the board and in cash-outs, but can't fix a prize.
 */
export const CURRENCIES = [
  { code: "ARS", prize: true }, { code: "BRL", prize: true }, { code: "MXN", prize: true },
  { code: "EUR", prize: true }, { code: "GBP", prize: true }, { code: "CAD", prize: true },
  { code: "CHF", prize: true }, { code: "THB", prize: true },
  { code: "TRY", prize: false }, { code: "CLP", prize: false }, { code: "COP", prize: false },
] as const;

export const PRIZE_CURRENCIES = ["ARS", "BRL", "MXN", "EUR", "GBP", "CAD", "CHF", "THB"] as const satisfies readonly (typeof CURRENCIES)[number]["code"][];
export type PrizeCurrency = (typeof PRIZE_CURRENCIES)[number];
export const DISPLAY_ONLY = CURRENCIES.filter((c) => !c.prize).map((c) => c.code);
