import { NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeArticleAudit } from "@/lib/kb/audit";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "review_article", ["editor", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId, profile } = auth;
  const { id } = await params;
  const supabase = createSupabaseAdminClient();

  const { data: current, error } = await supabase.from("articles").select("*").eq("id", id).single();
  if (error || !current) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  if (profile.role === "editor" && current.created_by !== userId) {
    return NextResponse.json({ error: "Editors can only submit their own articles." }, { status: 403 });
  }

  const { data: updated, error: upErr } = await supabase
    .from("articles")
    .update({ status: "in_review", updated_by: userId })
    .eq("id", id)
    .select("*")
    .single();
  if (upErr || !updated) return NextResponse.json({ error: upErr?.message || "Failed" }, { status: 400 });

  await writeArticleAudit(
    {
      actorId: userId,
      action: "article.submit_review",
      articleId: id,
      oldData: current,
      newData: updated,
    },
    request,
  );
  return NextResponse.json({ article: updated });
}
