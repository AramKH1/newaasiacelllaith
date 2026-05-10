import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { PageHeader } from "@/components/ui/page-header";
import { NotificationCenterClient } from "@/components/notifications/notification-center-client";

export default async function NotificationsPage() {
  await requireAuth(ALL_BASIC_PORTAL_ROLES);

  return (
    <div>
      <PageHeader title="Notification Center" subtitle="Read/unread updates linked to your account." />
      <NotificationCenterClient />
    </div>
  );
}

