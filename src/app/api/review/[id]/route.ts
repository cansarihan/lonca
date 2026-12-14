import { NextResponse } from "next/server";
import { runReview, ReviewError } from "@/lib/server/review";
import { store } from "@/lib/server/store";

const num = async (params: Promise<{ id: string }>) => Number((await params).id);

/** The bounty's AI review, if one has run. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  // `available` is false when the server has no Anthropic key; the panel then stays hidden.
  return NextResponse.json({ review: (await store.review(await num(params))) ?? null, available: Boolean(process.env.ANTHROPIC_API_KEY) });
}

/** Run the review once entries have closed. One per bounty; later calls return the same one. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = await num(params);
  if (!Number.isInteger(id) || id < 1) return NextResponse.json({ error: "Which bounty?" }, { status: 400 });
  try {
    return NextResponse.json({ review: await runReview(id) });
  } catch (e) {
    if (e instanceof ReviewError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error(e);
    return NextResponse.json({ error: "The review failed. Try again in a minute." }, { status: 502 });
  }
}
