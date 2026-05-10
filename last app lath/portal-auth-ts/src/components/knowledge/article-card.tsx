import Link from "next/link";

type Article = {
  id: string;
  code?: string | null;
  title?: string | null;
  summary?: string | null;
  status?: string | null;
  updated_at?: string | null;
};

export function ArticleCard({ article }: { article: Article }) {
  return (
    <article className="card">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <strong>{article.title || "Untitled"}</strong>
        <span className="roleBadge">{article.status || "draft"}</span>
      </div>
      <p className="muted">{article.code || "-"}</p>
      <p>{article.summary || "No summary."}</p>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <small className="muted">
          {article.updated_at ? new Date(article.updated_at).toLocaleString() : "Unknown date"}
        </small>
        <Link href={`/knowledge/${article.id}`}>Open</Link>
      </div>
    </article>
  );
}
