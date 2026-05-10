import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { getDashboardStats } from "@/lib/data/queries";

export default async function AnalyticsPage() {
  await requireAuth(["admin", "super_admin", "manager", "team_leader"]);
  const stats = await getDashboardStats();

  return (
    <div>
      <PageHeader title="Analytics" subtitle="High-level operational metrics." />
      <div className="gridCards">
        <div className="card"><h3>Total Articles</h3><p>{stats.articles}</p></div>
        <div className="card"><h3>Total Shops</h3><p>{stats.shops}</p></div>
        <div className="card"><h3>Total Systems</h3><p>{stats.systems}</p></div>
        <div className="card"><h3>Open Issues</h3><p>{stats.openIssues}</p></div>
      </div>
    </div>
  );
}
