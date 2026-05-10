import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { ReviewQueueClient } from "@/components/knowledge/review-queue-client";

export default async function ReviewQueuePage() {
  const { profile } = await requireAuth(["editor", "admin", "super_admin", "team_leader", "moderator"]);
  return (
    <div>
      <PageHeader title="Review Queue" subtitle="Drafts submitted for editorial/admin review." />
      <ReviewQueueClient canPublish={profile.role === "admin" || profile.role === "super_admin"} />
    </div>
  );
}
