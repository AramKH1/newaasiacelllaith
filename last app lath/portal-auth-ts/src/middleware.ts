import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";
import { NextResponse, type NextRequest } from "next/server";

/** Static KB HTML may call /api/admin/* from another origin — set PORTAL_HTML_ORIGIN to that origin (or leave unset for "*"). */
function adminApiCorsHeaders(request: NextRequest): HeadersInit {
  const envOrigin = process.env.PORTAL_HTML_ORIGIN?.trim();
  const reqOrigin = request.headers.get("origin");
  const allowOrigin =
    envOrigin && envOrigin !== ""
      ? envOrigin
      : reqOrigin && reqOrigin !== ""
        ? reqOrigin
        : "*";
  const headers: Record<string, string> = {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    Vary: "Origin",
  };
  if (allowOrigin !== "*") {
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
}

/**
 * Keeps Supabase auth cookies fresh via `getSession()`.
 * Fine-grained RBAC is enforced in Route Handlers with `requirePermissionForApi` / `requireAdminContext` (Postgres RPC).
 */
/** Optional auth pipeline tracing (server logs): PORTAL_AUTH_DIAG=1 */
function portalMwDiag(note: string, extra: Record<string, unknown>) {
  try {
    if (process.env.PORTAL_AUTH_DIAG !== "1" && process.env.PORTAL_AUTH_DIAG !== "true") return;
    console.log(JSON.stringify({ tag: "portal_mw_auth", ts: new Date().toISOString(), note, ...extra }));
  } catch {
    /** ignore */
  }
}

export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path.startsWith("/api/admin")) {
    if (request.method === "OPTIONS") {
      return new NextResponse(null, { status: 204, headers: adminApiCorsHeaders(request) });
    }
  }

  let response = NextResponse.next({ request });
  const { url: supabaseUrl, anon: supabaseAnonKey } = getSupabasePublicEnv();

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value, options }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  const { data: sessData } = await supabase.auth.getSession();
  const hasSess = Boolean(sessData?.session?.user?.id);
  portalMwDiag("getSession", {
    path,
    hasSession: hasSess,
    supabaseAuthCookiePresent: request.cookies.getAll().some((c) => /^sb-.*-auth-token$/.test(c.name)),
  });

  if (path.startsWith("/api/admin")) {
    const ch = adminApiCorsHeaders(request);
    Object.entries(ch).forEach(([k, v]) => {
      response.headers.set(k, String(v));
    });
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
