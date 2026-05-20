import { portalAuthDiagLog } from "@/lib/auth/auth-session-diagnostics";
import { createClient, type User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";
import { AppRole, UserProfile } from "@/types/auth";
import { cookies } from "next/headers";
const PROFILE_SELECT = "id,email,full_name,role,shop_id,permission_version";

/** Extract bearer for admin-style calls from static portals. */
export function getBearerFromRequest(request?: Request): string {
  if (!request) return "";
  const authHeader = request.headers.get("authorization") ?? "";
  return authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
}

function readAuthCookiePayload(raw: string) {
  try {
    if (!raw.startsWith("base64-")) return null;
    const decoded = decodeURIComponent(raw.slice("base64-".length));
    return JSON.parse(Buffer.from(decoded, "base64").toString("utf8")) as {
      access_token?: string;
      user?: { id?: string; email?: string };
    };
  } catch {
    return null;
  }
}

async function loadProfileRow(userId: string, accessToken: string | undefined): Promise<UserProfile | null> {
  const pub = getSupabasePublicEnv();
  let profile: unknown = null;

  if (accessToken && pub.url && pub.anon) {
    const url = new URL(`${pub.url}/rest/v1/profiles`);
    url.searchParams.set("select", PROFILE_SELECT);
    url.searchParams.set("id", `eq.${userId}`);
    const res = await fetch(url.toString(), {
      headers: {
        apikey: pub.anon,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });
    if (res.ok) {
      const rows = (await res.json()) as unknown[];
      profile = rows[0] ?? null;
    } else {
      portalAuthDiagLog("resolve_api_auth_rest_profiles_failed", { userId, status: res.status });
    }
  }

  if (!profile) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from("profiles").select(PROFILE_SELECT).eq("id", userId).single();
    profile = data;
    if (error)
      portalAuthDiagLog("resolve_api_auth_profiles_fallback_error", {
        userId,
        message: error.message,
        code: error.code,
      });
  }

  return (profile as UserProfile) ?? null;
}

export type ResolvedApiAuth =
  | { ok: true; userId: string; accessToken: string | undefined; profile: UserProfile }
  | { ok: false };

/**
 * Resolves the caller for Route Handlers: `Authorization: Bearer` (static portal) or Supabase cookies (Next).
 * Loads `profiles` from Postgres (not from the client).
 */
export async function resolveApiAuth(request?: Request): Promise<ResolvedApiAuth> {
  const bearer = getBearerFromRequest(request);
  const { url: supabaseUrl, anon: supabaseAnonKey } = getSupabasePublicEnv();

  let user: User | null = null;
  let accessToken: string | undefined;

  if (bearer && supabaseUrl && supabaseAnonKey) {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
    });
    const {
      data: { user: u },
      error,
    } = await supabase.auth.getUser(bearer);
    if (!error && u) {
      user = u;
      accessToken = bearer;
    }
  }

  if (!user?.id) {
    const cookieStore = await cookies();
    const supabase = await createSupabaseServerClient();
    const {
      data: { user: verifiedUser },
      error: getUserErr,
    } = await supabase.auth.getUser();
    if (!getUserErr && verifiedUser?.id) {
      user = verifiedUser;
    }
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!accessToken && session?.access_token) accessToken = session.access_token;
    if (!user?.id && session?.user?.id) user = session.user;

    if (!user?.id) {
      const ref = supabaseUrl ? new URL(supabaseUrl).hostname.split(".")[0] : null;
      const cookieName = ref ? `sb-${ref}-auth-token` : null;
      if (cookieName) {
        const raw = cookieStore.get(cookieName)?.value;
        if (raw) {
          let payload = readAuthCookiePayload(raw);
          if (!payload && raw.trim().startsWith("{")) {
            try {
              payload = JSON.parse(raw) as {
                access_token?: string;
                user?: { id?: string; email?: string };
              };
            } catch {
              payload = null;
            }
          }
          if (payload?.user?.id) {
            user = { id: payload.user.id, email: payload.user.email } as User;
            accessToken = payload.access_token ?? accessToken;
          }
        }
      }
    }
  }

  if (!user?.id) return { ok: false };

  const profile = await loadProfileRow(user.id, accessToken);
  if (!profile) {
    portalAuthDiagLog("resolve_api_auth_profile_missing", {
      userId: user.id,
      hadBearer: Boolean(bearer || accessToken),
    });
    return { ok: false };
  }

  return { ok: true, userId: user.id, accessToken, profile };
}

export function profileRoleAllowed(profile: UserProfile, allowedRoles?: AppRole[]): boolean {
  if (!allowedRoles?.length) return true;
  return allowedRoles.includes(profile.role as AppRole);
}
