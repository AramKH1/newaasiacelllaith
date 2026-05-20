import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { getCategoriesAndDomains } from "@/lib/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { ArticleCard } from "@/components/knowledge/article-card";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function KnowledgeHomePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; lang?: string; category_id?: string; domain_id?: string }>;
}) {
  const { profile } = await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const lang = params.lang || "en";
  const q = params.q?.trim();

  let qb = supabase
    .from("articles")
    .select("id,code,title,summary,status,updated_at,article_translations(lang_code,title,summary)")
    .order("updated_at", { ascending: false })
    .limit(60);
  if (profile.role === "agent" || profile.role === "shop_manager") qb = qb.eq("status", "published");
  if (params.status) qb = qb.eq("status", params.status);
  if (params.category_id) qb = qb.eq("category_id", params.category_id);
  if (params.domain_id) qb = qb.eq("domain_id", params.domain_id);
  if (q) qb = qb.or(`title.ilike.%${q}%,summary.ilike.%${q}%,code.ilike.%${q}%`);
  const { data } = await qb;
  type ArticleRow = { id: string; code: string; title: string; summary: string | null; status: string; updated_at: string; article_translations?: { lang_code: string; title: string | null; summary: string | null }[] };
  const articles = (data ?? []).map((a: ArticleRow) => {
    const t = (a.article_translations || []).find((x) => x.lang_code === lang);
    return { ...a, title: t?.title || a.title, summary: t?.summary || a.summary };
  });
  const { categories, domains } = await getCategoriesAndDomains();

  return (
    <div>
      <PageHeader title="Home Knowledge Page" subtitle="Latest operational knowledge articles." />
      <form method="get" className="card" style={{ marginBottom: 12, display: "grid", gap: 8 }}>
        <input name="q" placeholder="Search title/code/summary" defaultValue={params.q || ""} />
        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(4,minmax(0,1fr))" }}>
          <select name="lang" defaultValue={lang}>
            <option value="en">English</option>
            <option value="ar">Arabic</option>
            <option value="ku">Kurdish</option>
          </select>
          <select name="status" defaultValue={params.status || ""}>
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="in_review">In review</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
          <select name="category_id" defaultValue={params.category_id || ""}>
            <option value="">All categories</option>
            {categories.map((c: { id: string; name: string; slug: string }) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select name="domain_id" defaultValue={params.domain_id || ""}>
            <option value="">All domains</option>
            {domains.map((d: { id: string; name: string; slug: string }) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
        <button type="submit">Filter</button>
      </form>
      <div style={{ display: "grid", gap: 12 }}>
        {articles.map((article) => (
          <ArticleCard key={article.id} article={article} />
        ))}
        {!articles.length ? <div className="card muted">No articles found.</div> : null}
      </div>
    </div>
  );
}
