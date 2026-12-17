// Signed session cookie: "<expiry ms>.<hex HMAC-SHA256(expiry)>". Works in Node functions and middleware.
const COOKIE = "trc_session";
const enc = new TextEncoder();
async function hmac(msg) {
  const key = await crypto.subtle.importKey("raw", enc.encode(process.env.SESSION_SECRET || ""), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
export async function makeSession(hours = 8) {
  const exp = String(Date.now() + hours * 3600 * 1000);
  return COOKIE + "=" + exp + "." + (await hmac(exp)) + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + hours * 3600;
}
export function clearSession() { return COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0"; }
export async function isAuthed(request) {
  if (!process.env.SESSION_SECRET) return false;
  const raw = (request.headers.get("cookie") || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await hmac(exp));
}
export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra } });
}
