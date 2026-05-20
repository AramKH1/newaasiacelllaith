import { requireAuth } from "@/lib/auth/require-auth";
import { evaluatePermission } from "@/lib/auth/require-permission";
import { PageHeader } from "@/components/ui/page-header";
import { AgentFeedbackQueueClient } from "@/components/knowledge/agent-feedback-queue-client";
import { EditorWorkspaceClient } from "@/components/knowledge/editor-workspace-client";
import { ReviewQueueClient } from "@/components/knowledge/review-queue-client";

export default async function EditorWorkspacePage() {
  const { profile, userId } = await requireAuth(["editor", "admin", "super_admin", "team_leader", "moderator"]);
  const feedbackAuthz = await evaluatePermission(userId, "view_agent_feedback");
  const canViewFeedback =
    Boolean(feedbackAuthz) || profile.role === "editor" || profile.role === "admin" || profile.role === "super_admin";

  return (
    <div>
      <PageHeader title="Editor Workspace" subtitle="Multilingual drafts, review submission, and content updates." />
      <EditorWorkspaceClient />
      {canViewFeedback ? <AgentFeedbackQueueClient /> : null}
      <div style={{ marginTop: 12 }}>
        <ReviewQueueClient canPublish={profile.role === "admin" || profile.role === "super_admin"} />
      </div>
    </div>
  );
}
