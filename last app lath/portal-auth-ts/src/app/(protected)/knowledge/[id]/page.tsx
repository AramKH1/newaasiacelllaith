import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { canAccessEditor } from "@/lib/auth/role-helpers";
import { getArticleById } from "@/lib/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import { ArticleDetailClient } from "@/components/knowledge/article-detail-client";
import Link from "next/link";
import { notFound } from "next/navigation";

export default async function ArticleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const { profile } = await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const { id } = await params;
  const s = await searchParams;
  const lang = s.lang || "en";
  const article = await getArticleById(id);
  if (!article) notFound();

  return (
    <div>
      <div style={{ marginBottom: 12 }}>
        <Link href="/knowledge" style={{ fontSize: 13 }}>← Back to Knowledge Home</Link>
      </div>
      <PageHeader title="Article Detail" subtitle={`${article.code || ""} · v${article.version || 1}`} />
      <form method="get" className="card" style={{ marginBottom: 12, padding: "8px 12px", display: "inline-flex", gap: 8, alignItems: "center" }}>
        <select name="lang" defaultValue={lang} style={{ padding: "4px 8px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9" }}>
          <option value="en">English</option>
          <option value="ar">Arabic</option>
          <option value="ku">Kurdish</option>
        </select>
        <button type="submit" style={{ padding: "4px 10px", background: "#1d4ed8", color: "#fff", border: "none", borderRadius: 4, cursor: "pointer", fontSize: 12 }}>Apply</button>
      </form>
      <ArticleDetailClient
        article={{
          id: article.id,
          code: article.code,
          title: article.title,
          summary: article.summary,
          body_markdown: article.body_markdown,
          status: article.status,
          version: article.version,
          updated_at: article.updated_at,
          path: article.path,
          article_translations: article.article_translations,
        }}
        currentLang={lang}
        canEdit={canAccessEditor(profile.role)}
      />
    </div>
  );
}
