import { requireAuth } from "@/lib/auth/require-auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";

export default async function SearchAnalyticsPage() {
  await requireAuth(["admin", "super_admin", "manager", "team_leader"]);
  const supabase = await createSupabaseServerClient();

  const [{ data: recent }, { data: zeroResults }, { data: slow }] = await Promise.all([
    supabase
      .from("search_events")
      .select("query,lang_code,result_count,duration_ms,created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("search_events")
      .select("query,lang_code,created_at")
      .eq("has_results", false)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("search_events")
      .select("query,duration_ms,created_at")
      .order("duration_ms", { ascending: false })
      .limit(50),
  ]);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <PageHeader title="Search Analytics" subtitle="Zero-results tracking, performance, and usage visibility." />
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Recent Searches</h3>
        <div style={{ display: "grid", gap: 6 }}>
          {(recent ?? []).map((r, idx) => (
            <div key={idx} className="muted">
              {r.query} · {r.lang_code || "any"} · {r.result_count} results · {r.duration_ms} ms
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Zero-results Queries</h3>
        <div style={{ display: "grid", gap: 6 }}>
          {(zeroResults ?? []).map((r, idx) => (
            <div key={idx} className="muted">
              {r.query} · {r.lang_code || "any"}
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Slowest Queries</h3>
        <div style={{ display: "grid", gap: 6 }}>
          {(slow ?? []).map((r, idx) => (
            <div key={idx} className="muted">
              {r.query} · {r.duration_ms} ms
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
