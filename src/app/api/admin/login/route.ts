import { NextResponse } from "next/server";
import { checkLogin, newSession, SESSION_COOKIE } from "@/lib/server/adminAuth";
import { clientIp, LimitError, take } from "@/lib/server/limits";

const cookie = (value: string, maxAge: number) => ({
  name: SESSION_COOKIE, value, maxAge, httpOnly: true, sameSite: "strict" as const, path: "/", secure: process.env.NODE_ENV === "production",
});

/** Sign in with the admin username and password. */
export async function POST(req: Request) {
  try {
    take("adminLogin", clientIp(req));
  } catch (e) {
    if (e instanceof LimitError) return NextResponse.json({ error: e.message }, { status: 429 });
    throw e;
  }
  const body = (await req.json().catch(() => null)) as { username?: unknown; password?: unknown } | null;
  if (!checkLogin(body?.username, body?.password)) return NextResponse.json({ error: "Wrong username or password." }, { status: 401 });
  const s = newSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookie(s.value, s.maxAge));
  return res;
}

/** Sign out. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookie("", 0));
  return res;
}
