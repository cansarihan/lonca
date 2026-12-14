import { NextResponse } from "next/server";
import { Networks, Transaction, TransactionBuilder } from "@stellar/stellar-sdk";
import { store } from "@/lib/server/store";
import { controlOf, mergeSignatures, MultisigError, signedBy } from "@/lib/server/multisig";
import { submitHeld, type Extra } from "@/lib/server/submit";
import { TxError } from "@/lib/server/tx";

async function state(id: string) {
  const p = await store.pending(id);
  if (!p) return null;
  const control = await controlOf(p.account);
  const tx = TransactionBuilder.fromXDR(p.xdr, Networks.TESTNET) as Transaction;
  const signed = control ? signedBy(tx, control) : { keys: [], weight: 0 };
  const expires = Number(tx.timeBounds?.maxTime ?? 0);
  return {
    id: p.id, account: p.account, summary: p.summary, xdr: p.xdr, created: p.created, expires,
    signers: control?.signers.map((s) => ({ key: s.key, signed: signed.keys.includes(s.key) })) ?? [],
    have: signed.weight, need: control?.threshold ?? 1, hash: p.hash ?? null, error: p.error ?? null,
  };
}

/** A shared account's transaction waiting for co-signers. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await state((await params).id);
  return s ? NextResponse.json(s) : NextResponse.json({ error: "No such approval." }, { status: 404 });
}

/** Add a co-signer's signature; submits as soon as there are enough. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const p = await store.pending(id);
  if (!p) return NextResponse.json({ error: "No such approval." }, { status: 404 });
  if (p.hash) return NextResponse.json(await state(id));
  const body = (await req.json().catch(() => null)) as { xdr?: string } | null;
  if (!body?.xdr) return NextResponse.json({ error: "Missing the signed transaction." }, { status: 400 });
  try {
    const control = await controlOf(p.account);
    if (!control) throw new MultisigError("The account is gone.");
    const base = TransactionBuilder.fromXDR(p.xdr, Networks.TESTNET) as Transaction;
    const before = signedBy(base, control).weight;
    const merged = mergeSignatures(base, TransactionBuilder.fromXDR(body.xdr, Networks.TESTNET) as Transaction, control);
    const weight = signedBy(merged, control).weight;
    if (weight === before) throw new MultisigError("That signature isn't from a co-signer who hasn't signed yet.");
    p.xdr = merged.toXDR();
    if (weight >= control.threshold) {
      try {
        p.hash = (await submitHeld(p.xdr, (p.extra ?? {}) as Extra)).hash;
      } catch (e) {
        p.error = e instanceof Error ? e.message : String(e);
      }
    }
    await store.setPending(p);
    return NextResponse.json(await state(id));
  } catch (e) {
    const msg = e instanceof MultisigError || e instanceof TxError ? e.message : "Couldn't add that signature.";
    if (!(e instanceof MultisigError) && !(e instanceof TxError)) console.error(e);
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
