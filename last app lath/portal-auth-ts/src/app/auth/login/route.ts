import { roleHome } from "@/lib/auth/role-routing";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

type PendingCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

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
    // Keep the full Supabase session cookie — compacting breaks SSR getSession/getUser.
    response.cookies.set(name, value, options);
  });
  return response;
}

