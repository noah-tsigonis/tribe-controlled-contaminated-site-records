import { clearSession, json } from "../lib/auth.js";
export async function POST() { return json({ ok: true }, 200, { "Set-Cookie": clearSession() }); }
