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
      published_at: new Date().toISOString(),
      updated_by: userId,
    })
    .eq("id", id)
    .select("*")
    .single();
  if (upErr || !updated) return NextResponse.json({ error: upErr?.message || "Failed" }, { status: 400 });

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
  return NextResponse.json({ article: updated });
}
