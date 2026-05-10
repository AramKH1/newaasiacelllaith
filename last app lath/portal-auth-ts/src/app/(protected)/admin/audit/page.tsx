import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { AuditLogClient } from "@/components/admin/audit-log-client";

export default async function AuditLogsPage() {
  await requireAuth(["admin", "super_admin"]);
  return (
    <div>
      <PageHeader title="Audit Logs" subtitle="Server-side immutable trail for sensitive operations." />
      <AuditLogClient />
    </div>
  );
}

