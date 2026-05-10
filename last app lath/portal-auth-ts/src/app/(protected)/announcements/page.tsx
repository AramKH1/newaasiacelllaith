import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { AnnouncementsAdminClient } from "@/components/announcements/announcements-admin-client";

export default async function AnnouncementsManagerPage() {
  await requireAuth(["admin", "super_admin"]);

  return (
    <div>
      <PageHeader title="Announcements Manager" subtitle="Manage and review portal announcements." />
      <AnnouncementsAdminClient />
    </div>
  );
}
