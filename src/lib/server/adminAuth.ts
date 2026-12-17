/**
 * Username and password for the admin desk. The password is stored only as an scrypt hash
 * (ADMIN_PASSWORD_HASH = "salt:hash", hex); a session is an HMAC-signed expiry in an
 * httpOnly, SameSite=Strict cookie, so no session table is needed and a restart keeps it valid.
 */
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "lonca_admin";
const TTL = 12 * 3600;

export function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${scryptSync(password, salt, 32).toString("hex")}`;
}

function equal(a: Buffer, b: Buffer) {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function checkLogin(username: unknown, password: unknown): boolean {
  const user = process.env.ADMIN_USERNAME, stored = process.env.ADMIN_PASSWORD_HASH;
  if (!user || !stored || typeof username !== "string" || typeof password !== "string" || password.length > 200) return false;
  const [salt, hash] = stored.split(":");
  const got = scryptSync(password, Buffer.from(salt, "hex"), 32);
  // Check both, always, so the reply time doesn't tell which one was wrong.
  const okUser = equal(Buffer.from(username), Buffer.from(user));
  const okPass = equal(got, Buffer.from(hash, "hex"));
  return okUser && okPass;
}

function secret() {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("ADMIN_SESSION_SECRET is not set.");
  return s;
}
const sign = (body: string) => createHmac("sha256", secret()).update(body).digest("base64url");

export function newSession() {
  const body = String(Math.floor(Date.now() / 1000) + TTL);
  return { value: `${body}.${sign(body)}`, maxAge: TTL };
}

export function validSession(cookieHeader: string | null): boolean {
  if (!process.env.ADMIN_SESSION_SECRET) return false;
  const raw = (cookieHeader ?? "").split(/;\s*/).find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  if (!raw) return false;
  const [body, mac] = raw.split(".");
  if (!body || !mac || !equal(Buffer.from(mac), Buffer.from(sign(body)))) return false;
  return Number(body) > Date.now() / 1000;
}
