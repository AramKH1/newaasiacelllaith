import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { UsersAdminClient } from "@/components/admin/users-admin-client";

export default async function UsersManagementPage() {
  await requireAuth(["admin", "super_admin"]);

  return (
    <div>
      <PageHeader title="Users Management" subtitle="Create, invite, enable/disable, assign role, and link scope/shop." />
      <UsersAdminClient />
    </div>
  );
}
