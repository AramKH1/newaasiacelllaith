import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { effectiveAllowsUnpublishedArticleAccess } from "@/lib/kb/effective-permissions";
import { createArticleVersion, writeArticleAudit } from "@/lib/kb/audit";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "view_articles", [
    "agent",
    "editor",
    "admin",
    "super_admin",
    "shop_manager",
  ]);
  if (!auth.ok) return auth.response;

  const { id } = await params;
  const lang = request.nextUrl.searchParams.get("lang")?.trim() || "en";
  const supabase = createSupabaseAdminClient();

  const { data: article, error } = await supabase
    .from("articles")
    .select(
      "id,code,article_code,title,detail_title,path,excerpt,summary,body_markdown,status,category_id,domain_id,tags,version,has_attachment,script_en,script_ar,updated_at,article_translations(lang_code,title,summary,body_markdown)",
    )
    .eq("id", id)
    .single();
  if (error || !article) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  const statusStr = String((article as { status?: string }).status || "");
  if (statusStr !== "published" && !effectiveAllowsUnpublishedArticleAccess(auth.effective.permissions)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const translation = (article.article_translations || []).find((t: any) => t.lang_code === lang);
  const a = article as any;
  return NextResponse.json({
    article: {
      ...article,
      code: a.code || a.article_code || String(a.id),
      title: translation?.title || article.title,
      summary: translation?.summary || (article as any).summary || (article as any).excerpt || "",
      body_markdown: translation?.body_markdown || article.body_markdown || "",
    },
  });
}

type UpdateArticleBody = {
  title?: string;
  summary?: string;
  body_markdown?: string;
  path?: string | null;
  category_id?: string | null;
  domain_id?: string | null;
  tags?: string[];
  lang_code?: "en" | "ar" | "ku";
  translation_title?: string;
  translation_summary?: string;
  translation_body_markdown?: string;
  related_article_ids?: string[];
};

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "edit_article", ["editor", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId, profile } = auth;
  const { id } = await params;
  const body = (await request.json()) as UpdateArticleBody;
  const supabase = createSupabaseAdminClient();

  const { data: current, error: currentErr } = await supabase.from("articles").select("*").eq("id", id).single();
  if (currentErr || !current) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  if (profile.role === "editor" && current.created_by !== userId) {
    return NextResponse.json({ error: "Editors can only edit their own articles." }, { status: 403 });
  }

  const patch: Record<string, unknown> = { updated_by: userId };
  if (body.title !== undefined) patch.title = body.title;
  if (body.summary !== undefined) patch.summary = body.summary;
  if (body.body_markdown !== undefined) patch.body_markdown = body.body_markdown;
  if (body.path !== undefined) patch.path = body.path;
  if (body.category_id !== undefined) patch.category_id = body.category_id;
  if (body.domain_id !== undefined) patch.domain_id = body.domain_id;
  if (body.tags !== undefined) patch.tags = body.tags;
  patch.version = (current.version ?? 1) + 1;

  const { data: updated, error } = await supabase.from("articles").update(patch).eq("id", id).select("*").single();
  if (error || !updated) return NextResponse.json({ error: error?.message || "Update failed" }, { status: 400 });

  if (body.lang_code && body.translation_title) {
    await supabase.from("article_translations").upsert({
      article_id: id,
      lang_code: body.lang_code,
      title: body.translation_title,
      summary: body.translation_summary ?? null,
      body_markdown: body.translation_body_markdown ?? null,
      updated_by: userId,
    });
  }

  if (body.related_article_ids) {
    await supabase.from("article_relations").delete().eq("article_id", id);
    const relationRows = body.related_article_ids
      .filter((relatedId) => relatedId && relatedId !== id)
      .map((relatedId) => ({ article_id: id, related_article_id: relatedId, created_by: userId }));
    if (relationRows.length) await supabase.from("article_relations").insert(relationRows);
  }

  await createArticleVersion({
    articleId: id,
    versionNo: updated.version ?? 1,
    snapshot: updated,
    changedBy: userId,
    changeType: "edit",
  });
  await writeArticleAudit(
    {
      actorId: userId,
      action: "article.update",
      articleId: id,
      oldData: current,
      newData: updated,
    },
    request,
  );

  return NextResponse.json({ article: updated });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "delete_article", ["editor", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId, profile } = auth;
  const { id } = await params;
  const supabase = createSupabaseAdminClient();

  const { data: current, error: currentErr } = await supabase.from("articles").select("*").eq("id", id).single();
  if (currentErr || !current) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  if (profile.role === "editor" && current.created_by !== userId) {
    return NextResponse.json({ error: "Editors can only delete their own articles." }, { status: 403 });
  }

  const { error } = await supabase.from("articles").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeArticleAudit(
    {
      actorId: userId,
      action: "article.delete",
      articleId: id,
      oldData: current,
    },
    request,
  );

  return NextResponse.json({ ok: true });
}
