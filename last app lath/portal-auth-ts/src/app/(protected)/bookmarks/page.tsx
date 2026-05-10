import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { PageHeader } from "@/components/ui/page-header";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function BookmarksPage() {
  const { userId } = await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("bookmarks")
    .select("id,article_id,articles(id,title,code,summary)")
    .eq("profile_id", userId)
    .limit(50);
  type BookmarkRow = {
    id: string;
    article_id: string;
    articles: { id: string; title: string | null; code: string | null; summary: string | null } | null;
  };
  const rows = (data ?? []) as unknown as BookmarkRow[];

  return (
    <div>
      <PageHeader title="Bookmarks" subtitle="Your saved knowledge items." />
      <div style={{ display: "grid", gap: 10 }}>
        {rows.map((bookmark) => (
          <div key={bookmark.id} className="card">
            <strong>{bookmark.articles?.title || "Untitled article"}</strong>
            <p className="muted">{bookmark.articles?.code || "-"}</p>
            <p>{bookmark.articles?.summary || "No summary."}</p>
          </div>
        ))}
        {!rows.length ? <div className="card muted">No bookmarks yet.</div> : null}
      </div>
    </div>
  );
}
