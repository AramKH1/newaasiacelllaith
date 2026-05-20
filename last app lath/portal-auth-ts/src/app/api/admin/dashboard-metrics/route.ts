import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_admin_shell", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const supabase = createSupabaseAdminClient();

  const [pending, feedback, zeroSearch, expiring, searches] = await Promise.all([
    supabase.from("articles").select("id", { count: "exact", head: true }).in("status", ["in_review", "review_pending"]),
    supabase.from("article_feedback").select("id", { count: "exact", head: true }).in("status", ["pending", "open"]),
    supabase.from("search_logs").select("id", { count: "exact", head: true }).eq("results_count", 0),
    supabase.from("articles").select("id", { count: "exact", head: true }).not("review_date", "is", null).gte("review_date", new Date().toISOString().split("T")[0]).lte("review_date", new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]),
    supabase.from("search_logs").select("id", { count: "exact", head: true }).gte("created_at", new Date().toISOString().split("T")[0]),
  ]);

  return NextResponse.json({
    pending_review: pending.count ?? 0,
    feedback_items: feedback.count ?? 0,
    zero_result_searches: zeroSearch.count ?? 0,
    expiring_reviews: expiring.count ?? 0,
    ai_acceptance_rate: 0,
    searches_today: searches.count ?? 0,
  });
}
