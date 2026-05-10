import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { NotificationCenterClient } from "@/components/notifications/notification-center-client";

export default async function NotificationsPage() {
  await requireAuth(["agent", "editor", "admin", "super_admin", "shop_manager"]);

  return (
    <div>
      <PageHeader title="Notification Center" subtitle="Read/unread updates linked to your account." />
      <NotificationCenterClient />
    </div>
  );
}

