import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { requireAuthForApi } from "@/lib/auth/require-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const FEEDBACK_SELECT = "id,article_id,feedback_type,status,comment,user_id,created_at,metadata";

type FeedbackBody = {
  article_code?: string;
  articleCode?: string;
  feedback_type?: string;
  comment?: string;
  status?: string;
  metadata?: Record<string, unknown>;
};

/**
 * Agent feedback — inserts via service role so rows persist even when PostgREST JWT / column quirks fail from kb.html.
 * Requires effective permission `submit_article_feedback` (see role_permissions).
 */
export async function POST(request: NextRequest) {
  const authByPerm = await requirePermissionForApi(request, "submit_article_feedback");
  let authUserId = "";
  if (authByPerm.ok) {
    authUserId = authByPerm.userId;
  } else {
    // Fallback for environments where role_permissions drifted and submit key is missing.
    const authByRole = await requireAuthForApi(request, [
      "agent",
      "editor",
      "admin",
      "super_admin",
      "team_leader",
      "moderator",
      "employee",
      "support",
      "shop_manager",
    ]);
    if (!authByRole.ok) return authByRole.response;
    authUserId = authByRole.userId;
  }

  let body: FeedbackBody;
  try {
    body = (await request.json()) as FeedbackBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const articleCode = String(body.article_code ?? body.articleCode ?? "").trim();
  const feedbackType = String(body.feedback_type ?? "general").slice(0, 120);
  const comment = String(body.comment ?? "").slice(0, 1500);
  const status = String(body.status ?? "pending").slice(0, 40);
  const meta =
    body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
      ? (body.metadata as Record<string, unknown>)
      : {};

  if (!articleCode) {
    return NextResponse.json({ error: "article_code required" }, { status: 400 });
  }

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: "Server misconfigured", hint: msg.includes("SERVICE_ROLE") ? "Set SUPABASE_SERVICE_ROLE_KEY on the host." : msg },
      { status: 503 },
    );
  }

  const byCode = await admin.from("articles").select("id").eq("code", articleCode).maybeSingle();
  let articleId: string | number | null | undefined = byCode.data?.id;

  if (!articleId && !byCode.error) {
    const byLegacy = await admin.from("articles").select("id").eq("article_code", articleCode).maybeSingle();
    articleId = byLegacy.data?.id;
  }

  const mergedMeta = {
    ...meta,
    article_code: articleCode,
    ...(articleId ? {} : { article_missing_in_db: true as const }),
  };

  const row: Record<string, unknown> = {
    user_id: authUserId,
    feedback_type: feedbackType,
    comment,
    status,
    metadata: mergedMeta,
  };
  if (articleId != null) {
    row.article_id = articleId;
  }

  const { error: insErr } = await admin.from("article_feedback").insert(row);

  if (insErr) {
    return NextResponse.json({ error: insErr.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

/** Staff queue — service role read so static KB and Next.js editors see the same rows regardless of PostgREST JWT quirks. */
export async function GET(request: NextRequest) {
  const authByPerm = await requirePermissionForApi(request, "view_agent_feedback");
  if (!authByPerm.ok) {
    // Fallback for environments where role_permissions drifted and editor lost the key,
    // while the user role is still editor/admin and should see the queue.
    const authByRole = await requireAuthForApi(request, ["editor", "admin", "super_admin"]);
    if (!authByRole.ok) return authByRole.response;
  }

  const rawLimit = request.nextUrl.searchParams.get("limit");
  const limit = Math.min(100, Math.max(1, Number(rawLimit) || 50));

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: "Server misconfigured", hint: msg.includes("SERVICE_ROLE") ? "Set SUPABASE_SERVICE_ROLE_KEY on the host." : msg },
      { status: 503 },
    );
  }

  const { data, error } = await admin
    .from("article_feedback")
    .select(FEEDBACK_SELECT)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ items: data ?? [] });
}
