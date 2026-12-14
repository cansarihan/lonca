/**
 * SEP-7 payment links: `web+stellar:pay?...` opens in any Stellar wallet that
 * supports the standard (Lobstr, Freighter mobile, others) with the payment filled in.
 */
import QRCode from "qrcode";
import { USDC } from "./testnet";

export function payUri(destination: string, opts: { amount?: number; memo?: string; msg?: string } = {}) {
  const p = new URLSearchParams({ destination, asset_code: USDC.code, asset_issuer: USDC.getIssuer() as string, network_passphrase: "Test SDF Network ; September 2015" });
  if (opts.amount) p.set("amount", String(opts.amount));
  if (opts.memo) { p.set("memo", opts.memo.slice(0, 28)); p.set("memo_type", "MEMO_TEXT"); }
  if (opts.msg) p.set("msg", opts.msg.slice(0, 300));
  return `web+stellar:pay?${p.toString().replace(/\+/g, "%20")}`;
}

export function qrSvg(data: string) {
  return QRCode.toString(data, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#121110", light: "#ffffff" } });
}
