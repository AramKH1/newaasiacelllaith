"use client";

import { useEffect, useState } from "react";

type ArticleRow = {
  id: string;
  code: string;
  title: string;
  summary: string | null;
  status: "draft" | "in_review" | "published" | "archived";
};

export function EditorWorkspaceClient() {
  const [items, setItems] = useState<ArticleRow[]>([]);
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState<string>("");

  async function load() {
    const res = await fetch("/api/kb/articles?status=draft", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) setItems(json.articles ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function createArticle(formData: FormData) {
    setMessage("");
    const payload = {
      code: String(formData.get("code") || ""),
      title: String(formData.get("title") || ""),
      summary: String(formData.get("summary") || ""),
      body_markdown: String(formData.get("body_markdown") || ""),
      lang_code: String(formData.get("lang_code") || "en"),
      translation_title: String(formData.get("translation_title") || ""),
      translation_summary: String(formData.get("translation_summary") || ""),
      translation_body_markdown: String(formData.get("translation_body_markdown") || ""),
    };
    const res = await fetch("/api/kb/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setMessage(res.ok ? "Article created as draft." : json.error || "Create failed");
    await load();
  }

  async function submitReview(articleId: string) {
    const res = await fetch(`/api/kb/articles/${articleId}/submit-review`, { method: "POST" });
    const json = await res.json();
    setMessage(res.ok ? "Submitted for review." : json.error || "Failed to submit review");
    await load();
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {message ? <div className="card">{message}</div> : null}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Create Article (Draft)</h3>
        <form action={createArticle} style={{ display: "grid", gap: 8 }}>
          <input name="code" placeholder="Code (e.g. PRE-001)" required />
          <input name="title" placeholder="Default title" required />
          <input name="summary" placeholder="Summary" />
          <textarea name="body_markdown" placeholder="Body markdown" rows={6} />
          <select name="lang_code" defaultValue="en">
            <option value="en">en</option>
            <option value="ar">ar</option>
            <option value="ku">ku</option>
          </select>
          <input name="translation_title" placeholder="Translation title" />
          <input name="translation_summary" placeholder="Translation summary" />
          <textarea name="translation_body_markdown" placeholder="Translation body markdown" rows={6} />
          <button type="submit">Create Draft</button>
        </form>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>My Drafts</h3>
        <div style={{ display: "grid", gap: 8 }}>
          {items.map((a) => (
            <div key={a.id} className="card" style={{ padding: 10 }}>
              <strong>{a.title}</strong>
              <p className="muted">{a.code} · {a.status}</p>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={() => setSelectedId(a.id)}>Edit</button>
                <button type="button" onClick={() => void submitReview(a.id)}>Submit for Review</button>
              </div>
            </div>
          ))}
          {!items.length ? <div className="muted">No drafts yet.</div> : null}
        </div>
      </div>

      {selectedId ? <ArticleEditCard articleId={selectedId} onSaved={() => void load()} /> : null}
    </div>
  );
}

type ArticleTranslation = { lang_code: string; title: string | null; summary: string | null; body_markdown: string | null };
type ArticleData = { id: string; code: string; title: string; summary: string | null; body_markdown: string | null; status: string; article_translations?: ArticleTranslation[] };

function ArticleEditCard({ articleId, onSaved }: { articleId: string; onSaved: () => void }) {
  const [message, setMessage] = useState("");
  const [article, setArticle] = useState<ArticleData | null>(null);
  const [langInfo, setLangInfo] = useState<{ code: string; trans: ArticleTranslation | null }>({ code: "en", trans: null });

  useEffect(() => {
    fetch(`/api/kb/articles/${articleId}`)
      .then((r) => r.json())
      .then((d) => { setArticle(d); })
      .catch(() => setMessage("Failed to load article"));
  }, [articleId]);

  useEffect(() => {
    if (!article) return;
    const trans = (article.article_translations || []).find((t) => t.lang_code === langInfo.code);
    setLangInfo((prev) => ({ ...prev, trans: trans ?? null }));
  }, [article, langInfo.code]);

  async function save(formData: FormData) {
    const payload = {
      title: String(formData.get("title") || ""),
      summary: String(formData.get("summary") || ""),
      body_markdown: String(formData.get("body_markdown") || ""),
      lang_code: String(formData.get("lang_code") || "en"),
      translation_title: String(formData.get("translation_title") || ""),
      translation_summary: String(formData.get("translation_summary") || ""),
      translation_body_markdown: String(formData.get("translation_body_markdown") || ""),
      related_article_ids: String(formData.get("related_article_ids") || "")
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean),
    };
    const res = await fetch(`/api/kb/articles/${articleId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setMessage(res.ok ? "Article updated and versioned." : json.error || "Update failed");
    onSaved();
  }

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Edit Article</h3>
      {message ? <p>{message}</p> : null}
      {!article ? <p className="muted">Loading article...</p> : (
        <form action={save} style={{ display: "grid", gap: 8 }}>
          <input name="title" placeholder="Title" required defaultValue={article.title} />
          <input name="summary" placeholder="Summary" defaultValue={article.summary || ""} />
          <textarea name="body_markdown" rows={6} placeholder="Body markdown" defaultValue={article.body_markdown || ""} />
          <select name="lang_code" defaultValue={langInfo.code} onChange={(e) => setLangInfo((prev) => ({ ...prev, code: e.target.value }))}>
            <option value="en">en</option>
            <option value="ar">ar</option>
            <option value="ku">ku</option>
          </select>
          <input name="translation_title" placeholder="Translation title" defaultValue={langInfo.trans?.title || ""} />
          <input name="translation_summary" placeholder="Translation summary" defaultValue={langInfo.trans?.summary || ""} />
          <textarea name="translation_body_markdown" rows={6} placeholder="Translation body markdown" defaultValue={langInfo.trans?.body_markdown || ""} />
          <input name="related_article_ids" placeholder="Related IDs comma separated" />
          <button type="submit">Save Changes</button>
        </form>
      )}
    </div>
  );
}
