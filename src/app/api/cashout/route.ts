import { NextResponse } from "next/server";
import { Gaian } from "@/lib/server/gaian";
import { loadRates } from "@/lib/server/rates";
import { memo } from "@/lib/server/memo";

/**
 * Preview a payout to a local QR. Gaian reads the QR (who, which country, which
 * currency) and its payout rate prices the USDC. Sending the payout needs a
 * KYC-verified Gaian user and mainnet USDC, so on testnet Lonca stops at the preview.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { qr?: string; amount?: number } | null;
  const qr = String(body?.qr ?? "").trim();
  const amount = Number(body?.amount);
  if (qr.length < 20 || qr.length > 1000) return NextResponse.json({ error: "Paste the full text of a payment QR code." }, { status: 400 });
  if (!Number.isFinite(amount) || amount <= 0) return NextResponse.json({ error: "Enter how much USDC to cash out." }, { status: 400 });

  try {
    const [parsed, rates] = await Promise.all([
      Gaian.parseQr(qr) as Promise<{ isValid?: boolean; country?: string; qrProvider?: string; currency?: string; beneficiaryName?: string; detailedQrInfo?: { bankName?: string | null } }>,
      memo("rates", 600, loadRates),
    ]);
    if (!parsed.isValid || !parsed.currency) return NextResponse.json({ error: "Gaian couldn't read that QR as a payment code." }, { status: 400 });
    const row = rates.rows.find((r) => r.currency === parsed.currency);
    return NextResponse.json({
      country: parsed.country,
      provider: parsed.qrProvider,
      currency: parsed.currency,
      beneficiary: parsed.beneficiaryName && parsed.beneficiaryName !== "UNKNOWN" ? parsed.beneficiaryName : null,
      bank: parsed.detailedQrInfo?.bankName ?? null,
      rate: row?.payout ?? null,
      reference: row?.oracle ?? null,
      local: row?.payout ? amount * row.payout : null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: /not supported/i.test(msg) ? "Gaian doesn't support payouts to this QR yet." : "Gaian couldn't read that QR." }, { status: 400 });
  }
}
