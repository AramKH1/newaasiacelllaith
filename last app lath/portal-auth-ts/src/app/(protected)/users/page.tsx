import { requirePermission } from "@/lib/auth/require-permission";
import { PageHeader } from "@/components/ui/page-header";
import { UsersAdminClient } from "@/components/admin/users-admin-client";

/** Align with `/api/admin/users`: anyone with effective `manage_users` (not only admin/super_admin). */
export default async function UsersManagementPage() {
  await requirePermission("manage_users");

  return (
    <div>
      <PageHeader title="Users Management" subtitle="Create, invite, enable/disable, assign role, and link scope/shop." />
      <UsersAdminClient />
    </div>
  );
}
