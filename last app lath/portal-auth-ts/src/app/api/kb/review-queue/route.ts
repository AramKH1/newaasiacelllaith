import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "review_article", ["editor", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const { userId, profile } = auth;
  const supabase = createSupabaseAdminClient();

  let qb = supabase
    .from("articles")
    .select("id,code,title,summary,status,updated_at,created_by")
    .eq("status", "in_review")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (profile.role === "editor") qb = qb.eq("created_by", userId);
  const { data, error } = await qb;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ queue: data ?? [] });
}
