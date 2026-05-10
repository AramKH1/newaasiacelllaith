import { portalAuthDiagLog } from "@/lib/auth/auth-session-diagnostics";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";
import { UserProfile } from "@/types/auth";
import type { User } from "@supabase/supabase-js";
import { cookies } from "next/headers";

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

export async function getUserProfile(): Promise<UserProfile | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  let user = session?.user;
  let accessToken = session?.access_token;

  if (!user) {
    const { url: supabaseUrl } = getSupabasePublicEnv();
    const ref = supabaseUrl ? new URL(supabaseUrl).hostname.split(".")[0] : null;
    const cookieName = ref ? `sb-${ref}-auth-token` : null;
    if (cookieName) {
      const raw = (await cookies()).get(cookieName)?.value;
      if (raw) {
        const payload = readAuthCookiePayload(raw);
        if (payload?.user?.id) {
          user = { id: payload.user.id, email: payload.user.email } as User;
          accessToken = payload.access_token;
        }
      }
    }
  }

  if (!user) return null;

  let profile: unknown = null;
  let error: unknown = null;
  const pub = getSupabasePublicEnv();
  if (accessToken && pub.url && pub.anon) {
    const url = new URL(`${pub.url}/rest/v1/profiles`);
    url.searchParams.set("select", "id,email,full_name,role,shop_id,permission_version");
    url.searchParams.set("id", `eq.${user.id}`);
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
      portalAuthDiagLog("get_user_profile_rest_failed", {
        userIdHint: user.id,
        status: res.status,
        path: "rest_profiles_bearer",
      });
      error = true;
    }
  }

  if (!profile) {
    const q = await supabase
      .from("profiles")
      .select("id,email,full_name,role,shop_id,permission_version")
      .eq("id", user.id)
      .single();
    profile = q.data;
    error = q.error;
    if (q.error) {
      portalAuthDiagLog("get_user_profile_supabase_fallback_error", {
        userIdHint: user.id,
        message: q.error.message,
        code: q.error.code,
      });
    }
  }

  if (error || !profile) {
    portalAuthDiagLog("get_user_profile_null", {
      userIdHint: user?.id ?? null,
      hadError: Boolean(error),
      roleHydration: "profiles_row_missing_or_denied",
    });
    return null;
  }

  return profile as UserProfile;
}
