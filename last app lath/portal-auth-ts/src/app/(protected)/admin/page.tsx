import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";

export default async function AdminPage() {
  await requireAuth(["admin", "super_admin", "manager"]);

  return (
    <div>
      <PageHeader title="Admin Dashboard" subtitle="Operational controls and platform governance." />
      <div className="gridCards">
        <div className="card"><h3>Users & Roles</h3><p className="muted">Managed from backend role policies.</p></div>
        <div className="card"><h3>Announcements</h3><p className="muted">Create and publish messages.</p></div>
        <div className="card"><h3>Reports</h3><p className="muted">Schedule operational reports.</p></div>
        <div className="card">
          <h3>Audit</h3>
          <p className="muted">Review critical actions.</p>
          <Link href="/admin/audit">Open audit logs</Link>
        </div>
      </div>
    </div>
  );
}
