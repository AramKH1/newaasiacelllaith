import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeArticleAudit } from "@/lib/kb/audit";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "publish_article", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const { id } = await params;
  const body = await request.json().catch(() => ({})) as { notes?: string };
  const notes = String(body.notes || "").trim();
  if (!notes) return NextResponse.json({ error: "Review notes are required" }, { status: 400 });

  const supabase = createSupabaseAdminClient();

  const { data: current, error } = await supabase.from("articles").select("*").eq("id", id).single();
  if (error || !current) return NextResponse.json({ error: "Article not found" }, { status: 404 });

  // Set article back to draft
  const { data: updated, error: upErr } = await supabase
    .from("articles")
    .update({ status: "draft", updated_by: userId })
    .eq("id", id)
    .select("*")
    .single();
  if (upErr || !updated) return NextResponse.json({ error: upErr?.message || "Failed" }, { status: 400 });

  // Store review notes in article_feedback
  try {
    await supabase.from("article_feedback").insert({
      article_id: id,
      user_id: userId,
      feedback_type: "review_request",
      comment: notes,
      status: "open",
    });
  } catch (_) { /* feedback insert failure should not block action */ }

  // Create notification for the article editor
  if (current.created_by) {
    try {
      await supabase.from("notifications").insert({
        user_id: current.created_by,
        title: "Article returned for changes",
        body: notes,
        type: "review_request",
        metadata: { article_id: id, reviewer_id: userId },
      });
    } catch (_) { /* notification failure should not block action */ }
  }

  try {
    await writeArticleAudit(
      {
        actorId: userId,
        action: "article.request_changes",
        articleId: id,
        oldData: current,
        newData: updated,
      },
      request,
    );
  } catch (_) { /* audit failure should not block action */ }
  return NextResponse.json({ article: updated, message: "Changes requested" });
}
