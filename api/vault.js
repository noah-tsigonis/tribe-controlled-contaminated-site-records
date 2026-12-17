import { put, get } from "@vercel/blob";
import { isAuthed, json } from "../lib/auth.js";
// One file per community. The private part (salt, iv, data) is ciphertext: notes are encrypted in the browser with the
// site's key before they reach this function. The readable parts are "pub" (entries approved for public release) and
// "hide" (ID numbers of state sites the tribe left out of its public record).
const WS = /^[a-z0-9-]{1,60}$/;
const B64 = /^[A-Za-z0-9+/=]+$/;
const PUB_KEYS = ["id", "title", "kind", "siteId", "parentId", "text", "coords", "village", "updated", "cstatus", "created", "about"];
function space(request) { const ws = new URL(request.url).searchParams.get("ws") || ""; return WS.test(ws) ? ws : null; }
function configured() { return !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID); }
function pubOk(pub) {
  if (pub === undefined) return true;
  if (!Array.isArray(pub) || pub.length > 500) return false;
  return pub.every((e) => e && typeof e === "object" && !Array.isArray(e) && Object.keys(e).every((k) => PUB_KEYS.includes(k)) &&
    Array.isArray(e.coords) && e.coords.length === 2 && e.coords.every((n) => typeof n === "number" && isFinite(n)) &&
    ["id", "title", "kind", "text", "village", "updated", "parentId", "cstatus", "created", "about"].every((k) => e[k] == null || (typeof e[k] === "string" && e[k].length <= 5000)));
}
export async function GET(request) {
  if (!(await isAuthed(request))) return json({ error: "Sign in first." }, 401);
  const ws = space(request); if (!ws) return json({ error: "Unknown community." }, 400);
  if (!configured()) return json({ error: "storage_not_configured" }, 503);
  const r = await get("vaults/" + ws + ".json", { access: "private", useCache: false }).catch(() => null);
  if (!r || r.statusCode !== 200) return json({ empty: true });
  return new Response(r.stream, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
export async function PUT(request) {
  if (!(await isAuthed(request))) return json({ error: "Sign in first." }, 401);
  const ws = space(request); if (!ws) return json({ error: "Unknown community." }, 400);
  if (!configured()) return json({ error: "storage_not_configured" }, 503);
  const text = await request.text();
  if (text.length > 2_000_000) return json({ error: "Too large." }, 413);
  let v; try { v = JSON.parse(text); } catch (e) { return json({ error: "Bad data." }, 400); }
  const ok = v && v.v === 1 && [v.salt, v.iv, v.data].every((s) => typeof s === "string" && B64.test(s)) &&
    Object.keys(v).every((k) => ["v", "salt", "iv", "data", "updated", "pub", "hide"].includes(k)) && pubOk(v.pub) &&
    (v.hide === undefined || (Array.isArray(v.hide) && v.hide.length <= 5000 && v.hide.every((n) => typeof n === "number" && isFinite(n))));
  if (!ok) return json({ error: "Only encrypted layers are accepted." }, 400);
  try {
    await put("vaults/" + ws + ".json", JSON.stringify(v), { access: "private", allowOverwrite: true, addRandomSuffix: false, contentType: "application/json" });
    return json({ ok: true });
  } catch (err) { return json({ error: "Couldn't save." }, 500); }
}
