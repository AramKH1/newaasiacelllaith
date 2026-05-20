import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { effectiveAllowsUnpublishedArticleAccess } from "@/lib/kb/effective-permissions";
import { createArticleVersion, writeArticleAudit } from "@/lib/kb/audit";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_articles", [
    "agent",
    "editor",
    "admin",
    "super_admin",
    "shop_manager",
  ]);
  if (!auth.ok) return auth.response;

  const supabase = createSupabaseAdminClient();
  const query = request.nextUrl.searchParams.get("q")?.trim();
  const status = request.nextUrl.searchParams.get("status")?.trim();
  const categoryId = request.nextUrl.searchParams.get("category_id")?.trim();
  const domainId = request.nextUrl.searchParams.get("domain_id")?.trim();
  const lang = request.nextUrl.searchParams.get("lang")?.trim() || "en";

  let qb = supabase
    .from("articles")
    .select(
      "id,code,article_code,title,detail_title,path,excerpt,summary,status,tags,version,has_attachment,script_en,script_ar,category_id,domain_id,updated_at,article_translations(lang_code,title,summary)",
    )
    .order("updated_at", { ascending: false })
    .limit(200);

  if (!effectiveAllowsUnpublishedArticleAccess(auth.effective.permissions)) qb = qb.eq("status", "published");
  if (status) qb = qb.eq("status", status);
  if (categoryId) qb = qb.eq("category_id", categoryId);
  if (domainId) qb = qb.eq("domain_id", domainId);
  if (query) qb = qb.or(`title.ilike.%${query}%,summary.ilike.%${query}%,code.ilike.%${query}%`);

  const { data, error } = await qb;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const rows = (data ?? []).map((row: any) => {
    const translation = (row.article_translations || []).find((t: any) => t.lang_code === lang);
    return {
      ...row,
      // code falls back to article_code for legacy rows
      code: row.code || row.article_code || String(row.id),
      title: translation?.title || row.title,
      summary: translation?.summary || row.summary || row.excerpt || "",
    };
  });
  return NextResponse.json({ articles: rows });
}

type CreateArticleBody = {
  code: string;
  title: string;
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
  attachments?: Array<{ storage_path: string; file_name: string; content_type?: string; size_bytes?: number }>;
};

export async function POST(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "create_article", ["editor", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;

  const body = (await request.json()) as CreateArticleBody;
  const supabase = createSupabaseAdminClient();

  const payload = {
    code: body.code,
    title: body.title,
    summary: body.summary ?? null,
    body_markdown: body.body_markdown ?? null,
    path: body.path ?? null,
    category_id: body.category_id ?? null,
    domain_id: body.domain_id ?? null,
    tags: body.tags ?? [],
    status: "draft",
    version: 1,
    created_by: userId,
    updated_by: userId,
  };

  const { data: created, error } = await supabase.from("articles").insert(payload).select("*").single();
  if (error || !created) return NextResponse.json({ error: error?.message || "Failed creating article" }, { status: 400 });

  if (body.lang_code && body.translation_title) {
    await supabase.from("article_translations").upsert({
      article_id: created.id,
      lang_code: body.lang_code,
      title: body.translation_title,
      summary: body.translation_summary ?? null,
      body_markdown: body.translation_body_markdown ?? null,
      created_by: userId,
      updated_by: userId,
    });
  }

  if (body.related_article_ids?.length) {
    const relationRows = body.related_article_ids
      .filter((id) => id && id !== created.id)
      .map((relatedId) => ({ article_id: created.id, related_article_id: relatedId, created_by: userId }));
    if (relationRows.length) await supabase.from("article_relations").upsert(relationRows);
  }

  if (body.attachments?.length) {
    const attachRows = body.attachments.map((a) => ({
      owner_type: "article",
      owner_id: created.id,
      storage_bucket: "attachments",
      storage_path: a.storage_path,
      file_name: a.file_name,
      content_type: a.content_type ?? null,
      size_bytes: a.size_bytes ?? null,
      created_by: userId,
      updated_by: userId,
    }));
    await supabase.from("attachments").insert(attachRows);
  }

  await createArticleVersion({
    articleId: created.id,
    versionNo: 1,
    snapshot: created,
    changedBy: userId,
    changeType: "create",
  });
  await writeArticleAudit(
    {
      actorId: userId,
      action: "article.create",
      articleId: created.id,
      newData: created,
    },
    request,
  );

  return NextResponse.json({ article: created }, { status: 201 });
}
