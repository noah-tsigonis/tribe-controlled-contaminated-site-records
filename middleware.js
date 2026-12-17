import { next } from "@vercel/functions";
import { isAuthed } from "./lib/auth.js";

// Everything except the login page, robots.txt and the API routes (which check the session themselves) needs a session.
export const config = { matcher: ["/((?!login\\.html|robots\\.txt|api/|favicon\\.ico).*)"] };

export default async function middleware(request) {
  if (await isAuthed(request)) {
    return next({ headers: { "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noimageindex" } });
  }
  return Response.redirect(new URL("/login.html", request.url), 302);
}
