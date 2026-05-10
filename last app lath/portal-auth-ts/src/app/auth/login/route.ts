import { roleHome } from "@/lib/auth/role-routing";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

type PendingCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

function compactAuthCookieValue(value: string) {
  if (!value.startsWith("base64-")) return value;
  try {
    const payload = Buffer.from(value.slice("base64-".length), "base64").toString("utf8");
    const parsed = JSON.parse(payload) as Record<string, unknown>;
    const user = (parsed.user ?? {}) as Record<string, unknown>;
    const compact = {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      expires_at: parsed.expires_at,
      expires_in: parsed.expires_in,
      token_type: parsed.token_type,
      /** Never stash JWT/metadata "role" — app RBAC uses public.profiles only */
      user: {
        id: user.id,
        email: user.email,
      },
    };
    return `base64-${Buffer.from(JSON.stringify(compact), "utf8").toString("base64")}`;
  } catch {
    return value;
  }
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const email = String(form.get("email") || "").trim();
  const password = String(form.get("password") || "");

  const { url: supabaseUrl, anon: supabaseAnonKey } = getSupabasePublicEnv();

  const pendingCookies: PendingCookie[] = [];
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value, options }) => {
          pendingCookies.push({ name, value, options });
        });
      },
    },
  });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    const msg = error?.message?.trim() || "Invalid login credentials";
    return NextResponse.redirect(new URL(`/kb.html`, request.url), 303);
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", data.user.id).single();
  if (!profile?.role) {
    return NextResponse.redirect(new URL("/kb.html", request.url), 303);
  }

  const response = NextResponse.redirect(new URL(roleHome(profile.role), request.url), 303);
  pendingCookies.forEach(({ name, value, options }) => {
    const cookieValue = name.includes("-auth-token") ? compactAuthCookieValue(value) : value;
    response.cookies.set(name, cookieValue, options);
  });
  return response;
}

