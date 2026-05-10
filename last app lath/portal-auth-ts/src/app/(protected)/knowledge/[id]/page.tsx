import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { getArticleById } from "@/lib/data/queries";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { notFound } from "next/navigation";

export default async function ArticleDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  await requireAuth(ALL_BASIC_PORTAL_ROLES);
  const { id } = await params;
  const s = await searchParams;
  const lang = s.lang || "en";
  const article = await getArticleById(id);
  if (!article) notFound();
  const translation = (article.article_translations || []).find((x: any) => x.lang_code === lang);

  return (
    <div>
      <PageHeader title="Article Detail" subtitle={`${article.code || ""} · v${article.version || 1}`} />
      <form method="get" className="card" style={{ marginBottom: 12 }}>
        <select name="lang" defaultValue={lang}>
          <option value="en">English</option>
          <option value="ar">Arabic</option>
          <option value="ku">Kurdish</option>
        </select>
        <button type="submit">Apply language</button>
      </form>
      <article className="card">
        <h2 style={{ marginTop: 0 }}>{translation?.title || article.title}</h2>
        <p className="muted">Status: {article.status}</p>
        <p>{translation?.summary || article.summary || "No summary"}</p>
        <pre style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>
          {translation?.body_markdown || article.body_markdown || ""}
        </pre>
      </article>
      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Related Articles</h3>
        <div style={{ display: "grid", gap: 8 }}>
          {(article.article_relations || []).map((r: any) => (
            <Link key={r.related_article_id} href={`/knowledge/${r.related_article_id}`}>
              {r.articles?.title || r.related_article_id}
            </Link>
          ))}
          {!article.article_relations?.length ? <span className="muted">No related articles.</span> : null}
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3 style={{ marginTop: 0 }}>Attachments</h3>
        <div style={{ display: "grid", gap: 6 }}>
          {(article.attachments || []).map((a: any) => (
            <a key={a.id} href={a.storage_path} target="_blank">
              {a.file_name}
            </a>
          ))}
          {!article.attachments?.length ? <span className="muted">No attachments.</span> : null}
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <Link href="/knowledge">Back to knowledge home</Link>
      </div>
    </div>
  );
}
