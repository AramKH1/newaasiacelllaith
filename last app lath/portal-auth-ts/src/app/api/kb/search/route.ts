import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createRequestScopedSupabase } from "@/lib/supabase/request-scoped";
import { effectiveAllowsUnpublishedArticleAccess } from "@/lib/kb/effective-permissions";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_articles", [
    "agent",
    "editor",
    "admin",
    "super_admin",
    "shop_manager",
  ]);
  if (!auth.ok) return auth.response;

  const startedAt = Date.now();
  const supabase = await createRequestScopedSupabase(request);

  const params = request.nextUrl.searchParams;
  const q = (params.get("q") || "").trim();
  const lang = params.get("lang") || null;
  const status = params.get("status") || null;
  const categoryId = params.get("category_id") || null;
  const domainId = params.get("domain_id") || null;
  const page = Math.max(1, Number(params.get("page") || "1"));
  const pageSize = Math.min(50, Math.max(1, Number(params.get("pageSize") || "20")));
  const offset = (page - 1) * pageSize;

  const includeUnpublished = effectiveAllowsUnpublishedArticleAccess(auth.effective.permissions);
  const safeStatus = includeUnpublished ? status : status === "published" ? "published" : null;

  const { data, error } = await supabase.rpc("search_kb_articles", {
    p_query: q,
    p_lang: lang,
    p_status: safeStatus,
    p_category_id: categoryId,
    p_domain_id: domainId,
    p_limit: pageSize,
    p_offset: offset,
    p_include_unpublished: includeUnpublished,
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  const rows = data ?? [];
  const durationMs = Date.now() - startedAt;

  try {
    const admin = createSupabaseAdminClient();
    await admin.from("search_events").insert({
      user_id: auth.userId,
      query: q,
      lang_code: lang,
      filters: {
        status: safeStatus,
        category_id: categoryId,
        domain_id: domainId,
        page,
        pageSize,
        role_scope: includeUnpublished ? "all_visible" : "published_only",
      },
      result_count: rows.length,
      duration_ms: durationMs,
      has_results: rows.length > 0,
    });
  } catch {
    /** keep search available even if analytics insert fails */
  }

  return NextResponse.json({
    items: rows,
    meta: {
      page,
      pageSize,
      resultCount: rows.length,
      durationMs,
      hasResults: rows.length > 0,
    },
  });
}
