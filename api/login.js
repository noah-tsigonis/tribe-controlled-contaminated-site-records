import { makeSession, json } from "../lib/auth.js";
// Open demo: any non-empty username and password starts a session. Nothing typed here is checked, logged or stored.
async function handler(request) {
  if (request.method !== "POST") return json({ error: "Use POST" }, 405);
  let body = {}; try { body = await request.json(); } catch (e) {}
  const filled = (v) => typeof v === "string" && v.trim().length > 0;
  if (!filled(body.username) || !filled(body.password)) return json({ error: "Type any username and password to continue." }, 400);
  return json({ ok: true }, 200, { "Set-Cookie": await makeSession() });
}
export { handler as POST };
