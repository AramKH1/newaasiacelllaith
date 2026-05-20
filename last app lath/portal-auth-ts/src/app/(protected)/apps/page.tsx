import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { PageHeader } from "@/components/ui/page-header";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AppsDirectoryPage() {
  await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("apps")
    .select("id,app_name,category,status,owner_team,notes")
    .order("app_name", { ascending: true })
    .limit(40);

  return (
    <div>
      <PageHeader title="Systems / Apps Directory" subtitle="Operational systems catalog." />
      <div style={{ display: "grid", gap: 10 }}>
        {(data ?? []).map((row: { id: number; app_name: string; category: string | null; status: string; owner_team: string | null; notes: string | null }) => (
          <div key={row.id} className="card">
          <strong>{row.app_name}</strong>
              <p className="muted">{row.category || "Uncategorized"} · {row.status}</p>
              <p>{row.owner_team || "-"}</p>
          </div>
        ))}
        {!data?.length ? <div className="card muted">No systems found.</div> : null}
      </div>
    </div>
  );
}
