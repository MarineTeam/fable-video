import { NextResponse } from "next/server";
import { auth0 } from "./lib/auth0";
import { keepToKids } from "./lib/features/kidGate";
import {
  adminGeoBypassEmails,
  adminGeoWhitelist,
  geoWhitelist,
  getGeoEnforcement,
  resolveGeoAccess,
} from "./lib/geo";
import { GEO_BLOCKED_HTML } from "./lib/geoBlockedPage";

// Next.js 16 network boundary (replaces middleware.js). Mounts the Auth0 v4
// routes (/auth/login, /auth/logout, /auth/callback, /auth/profile, ...) and
// keeps rolling sessions alive on every request.
export async function proxy(request) {
  const enforcement = await getGeoEnforcement();
  if (enforcement.geoEnabled || enforcement.adminGeoEnabled) {
    // Only read the session when a geo check might actually run — signed-
    // out visitors have no email to check against ADMIN_GEO_BYPASS_EMAILS,
    // and a session-read failure must not block the request (same
    // fail-open reasoning as the rest of this check).
    let email = null;
    try {
      const session = await auth0.getAnySession(request);
      email = session?.user?.email || null;
    } catch (err) {
      console.error("Could not read session for geo bypass check:", err);
    }
    const allowed = resolveGeoAccess({
      countryCode: request.headers.get("x-vercel-ip-country"),
      geoEnabled: enforcement.geoEnabled,
      geoWhitelist: geoWhitelist(),
      adminGeoEnabled: enforcement.adminGeoEnabled,
      adminGeoWhitelist: adminGeoWhitelist(),
      email,
      adminGeoBypassEmails: adminGeoBypassEmails(),
    });
    if (!allowed) {
      return new NextResponse(GEO_BLOCKED_HTML, {
        status: 403,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  }
  return (await keepToKids(auth0, request)) || auth0.middleware(request);
}

export const config = {
  matcher: [
    // Everything except static assets — the broad matcher is required for
    // rolling sessions to refresh on ordinary page/API traffic. The PWA
    // assets (manifest, service worker, icons — including the admin-set
    // icon route, api/app-icon) are excluded so they are served cleanly
    // without session-cookie churn. Scheduled jobs (api/cron) are excluded
    // too: their caller is Vercel's cron runner, which has no session and
    // whose requests may carry no country, so geo enforcement would refuse
    // them. CRON_SECRET is their gate (lib/cronAuth.js).
    // So is turning off the weekly email: mail services do it from wherever
    // they happen to be, and the signed token is the gate.
    "/((?!_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt|manifest.webmanifest|sw.js|sw-offline.js|.well-known/assetlinks.json|icon-192.png|icon-512.png|icon-maskable-512.png|apple-touch-icon.png|api/app-icon|api/cron/|api/peer$|unsubscribe|api/unsubscribe).*)",
  ],
};
