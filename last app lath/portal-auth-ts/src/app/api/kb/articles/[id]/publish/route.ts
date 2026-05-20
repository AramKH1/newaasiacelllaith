import { NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeArticleAudit } from "@/lib/kb/audit";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "publish_article", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const { id } = await params;
  const supabase = createSupabaseAdminClient();

  const { data: current, error } = await supabase.from("articles").select("*").eq("id", id).single();
  if (error || !current) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  const { data: updated, error: upErr } = await supabase
    .from("articles")
    .update({
      status: "published",
      updated_by: userId,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (upErr || !updated) return NextResponse.json({ error: upErr?.message || "Failed" }, { status: 400 });

  try {
    await writeArticleAudit(
      {
        actorId: userId,
        action: "article.publish",
        articleId: id,
        oldData: current,
        newData: updated,
      },
      request,
    );
  } catch (_) { /* audit failure should not block publish */ }

  // Notify the article editor that their article was approved
  if (current.created_by && current.created_by !== userId) {
    try {
      await supabase.from("notifications").insert({
        user_id: current.created_by,
        title: "Article approved and published",
        body: `Your article "${current.title || id}" has been approved and published.`,
        type: "article_approved",
        metadata: { article_id: id, approver_id: userId },
      });
    } catch (_) { /* notification failure should not block publish */ }
  }

  return NextResponse.json({ article: updated });
}
