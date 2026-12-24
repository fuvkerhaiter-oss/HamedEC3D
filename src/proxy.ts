import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isCrossSiteRequest } from "@/lib/security/headers";

export async function proxy(request: NextRequest) {
  // Site-wide CSRF guard: refuse state-changing requests sent from another site (before any session work).
  if (isCrossSiteRequest(request.method, request.nextUrl.pathname, request.headers)) {
    return NextResponse.json({ error: "Cross-site request refused" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }
  return await updateSession(request);
}

/**
 * Every run of this function counts as a server call, also in front of a page the CDN could serve alone. So it runs only
 * where it has something to do:
 *  - always for the API, the signed-in areas and the pages with forms;
 *  - for all other pages only when the visitor has a sign-in cookie to refresh, when something is being SENT (a form or a
 *    server action: CSRF guard), or when a sign-in comes back on the address (?code=, ?error_description=).
 * An anonymous visitor reading pages costs no server call here. (Next reads these values without running the file, so
 * they must stay plain text.) Checked by tests/unit/proxy-matcher.test.ts.
 */
export const config = {
  matcher: [
    "/api/((?!cron/|webhooks/|media/|health$|visit$).*)",
    "/(account|admin|auth|checkout|dev|notify|order|seller|withdraw)/:path*",
    "/rent-a-shop/lease",
    { source: "/((?!api/|media/|_next/|.*\\.[a-z0-9]{2,5}$).*)", has: [{ type: "header", key: "cookie", value: "(?:.*[;\\s])?sb-.*" }] },
    { source: "/((?!api/|media/|_next/|.*\\.[a-z0-9]{2,5}$).*)", has: [{ type: "header", key: "content-type" }] },
    { source: "/((?!api/|media/|_next/|.*\\.[a-z0-9]{2,5}$).*)", has: [{ type: "header", key: "next-action" }] },
    { source: "/((?!api/|media/|_next/|.*\\.[a-z0-9]{2,5}$).*)", has: [{ type: "query", key: "code" }] },
    { source: "/((?!api/|media/|_next/|.*\\.[a-z0-9]{2,5}$).*)", has: [{ type: "query", key: "error_description" }] },
  ],
};
