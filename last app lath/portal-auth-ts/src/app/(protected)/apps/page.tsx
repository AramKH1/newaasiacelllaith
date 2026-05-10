import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { PageHeader } from "@/components/ui/page-header";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AppsDirectoryPage() {
  await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("app_systems")
    .select("id,name,category,status,url,owner_team")
    .order("name", { ascending: true })
    .limit(40);

  return (
    <div>
      <PageHeader title="Systems / Apps Directory" subtitle="Operational systems catalog." />
      <div style={{ display: "grid", gap: 10 }}>
        {(data ?? []).map((row) => (
          <div key={row.id} className="card">
            <strong>{row.name}</strong>
            <p className="muted">{row.category || "Uncategorized"} · {row.status}</p>
            <p>{row.owner_team || "-"}</p>
          </div>
        ))}
        {!data?.length ? <div className="card muted">No systems found.</div> : null}
      </div>
    </div>
  );
}
