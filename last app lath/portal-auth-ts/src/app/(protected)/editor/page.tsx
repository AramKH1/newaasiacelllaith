import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { EditorWorkspaceClient } from "@/components/knowledge/editor-workspace-client";
import { ReviewQueueClient } from "@/components/knowledge/review-queue-client";

export default async function EditorWorkspacePage() {
  const { profile } = await requireAuth(["editor", "admin", "super_admin", "team_leader", "moderator"]);

  return (
    <div>
      <PageHeader title="Editor Workspace" subtitle="Multilingual drafts, review submission, and content updates." />
      <EditorWorkspaceClient />
      <div style={{ marginTop: 12 }}>
        <ReviewQueueClient canPublish={profile.role === "admin" || profile.role === "super_admin"} />
      </div>
    </div>
  );
}
