import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { getDashboardStats, getLatestArticles } from "@/lib/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { StatGrid } from "@/components/ui/stat-grid";
import { ArticleCard } from "@/components/knowledge/article-card";

export default async function DashboardPage() {
  const { profile } = await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const stats = await getDashboardStats();
  const latestArticles = await getLatestArticles(4);

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Operational snapshot for your current role." />
      <StatGrid
        stats={[
          { label: "Articles", value: stats.articles },
          { label: "Shops", value: stats.shops },
          { label: "Systems", value: stats.systems },
          { label: "Open Issues", value: stats.openIssues },
        ]}
      />
      <div style={{ marginTop: 16 }}>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Welcome {profile.full_name || profile.email}</h3>
          <p className="muted">Role-controlled session from Supabase Auth + profile role in database.</p>
        </div>
      </div>
      <div style={{ marginTop: 16, display: "grid", gap: 12 }}>
        {latestArticles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
      </div>
    </div>
  );
}
