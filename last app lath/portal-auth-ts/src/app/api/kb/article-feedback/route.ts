import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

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
  const auth = await requirePermissionForApi(request, "submit_article_feedback");
  if (!auth.ok) return auth.response;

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
    user_id: auth.userId,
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
