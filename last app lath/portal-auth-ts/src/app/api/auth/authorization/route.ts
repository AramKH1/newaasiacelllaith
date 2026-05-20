import { requireAuthForApi } from "@/lib/auth/require-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

/**
 * Canonical client payload for reactive auth UI (TanStack Query).
 * GET always hits Postgres via `get_effective_permissions` RPC — no cookie/localStorage role.
 */
export async function GET(request: Request) {
  const auth = await requireAuthForApi(request);
  if (!auth.ok) return auth.response;

  try {
    const { userId, profile } = auth;
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("get_effective_permissions", { p_target: userId });
    if (error) {
      return NextResponse.json(
        {
          error: error.message,
          hint: "Run supabase-rbac-permission-version.sql in the Supabase SQL editor.",
        },
        { status: 503 },
      );
    }
    return NextResponse.json({ profile, effective: data }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Authorization failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
