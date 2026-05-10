import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function getDashboardStats() {
  const supabase = await createSupabaseServerClient();

  const [articles, shops, apps, issues] = await Promise.all([
    supabase.from("articles").select("id", { count: "exact", head: true }),
    supabase.from("shops").select("id", { count: "exact", head: true }),
    supabase.from("app_systems").select("id", { count: "exact", head: true }),
    supabase.from("issue_reports").select("id", { count: "exact", head: true }),
  ]);

  return {
    articles: articles.count ?? 0,
    shops: shops.count ?? 0,
    systems: apps.count ?? 0,
    openIssues: issues.count ?? 0,
  };
}

export async function getLatestArticles(limit = 8) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("articles")
    .select("id,code,title,summary,status,updated_at,category_id,domain_id")
    .order("updated_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}

export async function searchArticles(query: string, limit = 20) {
  const supabase = await createSupabaseServerClient();
  if (!query.trim()) return [];
  const { data } = await supabase
    .from("articles")
    .select("id,code,title,summary,status,updated_at")
    .or(`title.ilike.%${query}%,summary.ilike.%${query}%,code.ilike.%${query}%`)
    .order("updated_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}

export async function getArticleById(articleId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("articles")
    .select(
      "id,code,title,summary,body_markdown,status,updated_at,version,category_id,domain_id,created_by,article_translations(lang_code,title,summary,body_markdown),article_relations(related_article_id,articles!article_relations_related_article_id_fkey(id,title,code,status)),attachments(id,file_name,storage_path,content_type,size_bytes)",
    )
    .eq("id", articleId)
    .single();
  return data;
}

export async function getCategoriesAndDomains() {
  const supabase = await createSupabaseServerClient();
  const [categories, domains] = await Promise.all([
    supabase.from("categories").select("id,name,slug").order("name", { ascending: true }),
    supabase.from("domains").select("id,name,slug").order("name", { ascending: true }),
  ]);
  return {
    categories: categories.data ?? [],
    domains: domains.data ?? [],
  };
}

export async function getAnnouncements(limit = 20) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("announcements")
    .select("id,title,body,level,is_active,updated_at")
    .order("updated_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}
