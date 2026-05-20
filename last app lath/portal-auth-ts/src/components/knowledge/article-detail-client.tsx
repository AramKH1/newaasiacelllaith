"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArticleEditForm } from "@/components/knowledge/article-edit-form";
import { ArticleBodyRenderer } from "@/components/knowledge/article-body-renderer";

type Translation = {
  lang_code: string;
  title: string | null;
  summary: string | null;
  body_markdown: string | null;
};

type ArticleData = {
  id: string;
  code: string | null;
  title: string;
  summary: string | null;
  body_markdown: string | null;
  status: string;
  version: number | null;
  updated_at: string | null;
  path?: string | null;
  article_translations?: Translation[];
};

type Props = {
  article: ArticleData;
  currentLang: string;
  canEdit: boolean;
};

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  draft: { bg: "#78350f", text: "#fde68a" },
  in_review: { bg: "#1e3a5f", text: "#93c5fd" },
  published: { bg: "#14532d", text: "#86efac" },
};

export function ArticleDetailClient({ article, currentLang, canEdit }: Props) {
  const [editing, setEditing] = useState(false);
  const router = useRouter();

  const translation = (article.article_translations || []).find((x) => x.lang_code === currentLang);
  const displayTitle = translation?.title || article.title;
  const displaySummary = translation?.summary || article.summary || "";
  const displayBody = translation?.body_markdown || article.body_markdown || "";
  const statusStyle = STATUS_COLORS[article.status] || STATUS_COLORS.draft;

  if (editing) {
    return (
      <ArticleEditForm
        article={article}
        currentLang={currentLang}
        onSaved={() => {
          setEditing(false);
          router.refresh();
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <div>
      {/* Header with title + edit button */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>{displayTitle}</h2>
          <div className="muted" style={{ marginTop: 4, fontSize: 13 }}>
            {article.code && <span>{article.code} · </span>}
            <span>v{article.version || 1}</span>
            {article.updated_at && (
              <span> · Updated {new Date(article.updated_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            className="roleBadge"
            style={{ background: statusStyle.bg, color: statusStyle.text, padding: "3px 10px", borderRadius: 4, fontSize: 12 }}
          >
            {article.status}
          </span>
          {canEdit && (
            <button
              onClick={() => setEditing(true)}
              style={{
                padding: "6px 14px",
                background: "#1d4ed8",
                color: "#fff",
                border: "none",
                borderRadius: 4,
                cursor: "pointer",
                fontSize: 13,
              }}
            >
              Edit
            </button>
          )}
        </div>
      </div>

      {/* Summary section */}
      {displaySummary && !displayBody && (
        <div className="card" style={{ marginBottom: 14, padding: 16 }}>
          <h4 style={{ margin: "0 0 8px 0", color: "#94a3b8", fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>Summary</h4>
          <p style={{ margin: 0, lineHeight: 1.6 }}>{displaySummary}</p>
        </div>
      )}

      {/* Body content - rendered with structured format support */}
      {displayBody && (
        <div className="card" style={{ padding: 16 }}>
          <ArticleBodyRenderer
            bodyMarkdown={displayBody}
            summary={displaySummary}
            lang={currentLang}
            articlePath={article.path || undefined}
            articleCode={article.code || undefined}
          />
        </div>
      )}
    </div>
  );
}
