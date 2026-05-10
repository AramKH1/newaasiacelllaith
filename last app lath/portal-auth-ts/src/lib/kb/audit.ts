import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

export async function writeArticleAudit(input: {
  actorId: string;
  action: string;
  articleId: string;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  metadata?: Record<string, unknown>;
}, request?: Request) {
  await writeAuditEvent(
    {
      actorId: input.actorId,
      action: input.action,
      entityType: "article",
      entityId: input.articleId,
      oldData: input.oldData ?? null,
      newData: input.newData ?? null,
      metadata: input.metadata ?? {},
    },
    request,
  );
}

export async function createArticleVersion(input: {
  articleId: string;
  versionNo: number;
  snapshot: Record<string, unknown>;
  changedBy: string;
  changeType: string;
}) {
  const admin = createSupabaseAdminClient();
  await admin.from("article_versions").insert({
    article_id: input.articleId,
    version_no: input.versionNo,
    snapshot: input.snapshot,
    change_type: input.changeType,
    changed_by: input.changedBy,
  });
}
