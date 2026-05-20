"use client";

import { useState } from "react";

type Translation = {
  lang_code: string;
  title: string | null;
  summary: string | null;
  body_markdown: string | null;
};

type ArticleData = {
  id: string;
  title: string;
  summary: string | null;
  body_markdown: string | null;
  article_translations?: Translation[];
};

type Props = {
  article: ArticleData;
  currentLang: string;
  onSaved: () => void;
  onCancel: () => void;
};

export function ArticleEditForm({ article, currentLang, onSaved, onCancel }: Props) {
  const [title, setTitle] = useState(article.title || "");
  const [summary, setSummary] = useState(article.summary || "");
  const [bodyMarkdown, setBodyMarkdown] = useState(article.body_markdown || "");
  const [lang, setLang] = useState(currentLang);
  const [transTitle, setTransTitle] = useState("");
  const [transSummary, setTransSummary] = useState("");
  const [transBody, setTransBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Load translation for selected language
  function loadTranslation(langCode: string) {
    const t = (article.article_translations || []).find((x) => x.lang_code === langCode);
    setTransTitle(t?.title || "");
    setTransSummary(t?.summary || "");
    setTransBody(t?.body_markdown || "");
  }

  // Initialize translation on first render
  useState(() => {
    loadTranslation(lang);
  });

  function handleLangChange(newLang: string) {
    setLang(newLang);
    loadTranslation(newLang);
  }

  async function handleSave() {
    if (!title.trim()) {
      setError("Title is required.");
      return;
    }
    setError(null);
    setSaving(true);

    const payload: Record<string, unknown> = {};
    if (title !== article.title) payload.title = title;
    if (summary !== (article.summary || "")) payload.summary = summary;
    if (bodyMarkdown !== (article.body_markdown || "")) payload.body_markdown = bodyMarkdown;

    if (transTitle.trim()) {
      payload.lang_code = lang;
      payload.translation_title = transTitle;
      payload.translation_summary = transSummary;
      payload.translation_body_markdown = transBody;
    }

    if (Object.keys(payload).length === 0) {
      setError("No changes to save.");
      setSaving(false);
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(`/api/kb/articles/${article.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        credentials: "include",
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || `Save failed (${res.status})`);
        setSaving(false);
        return;
      }

      setSuccess(true);
      setTimeout(() => {
        onSaved();
      }, 1500);
    } catch (e: any) {
      if (e.name === "AbortError") {
        setError("Request timed out. Please try again.");
      } else {
        setError(e.message || "Network error");
      }
      setSaving(false);
    }
  }

  return (
    <div className="card" style={{ padding: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h3 style={{ margin: 0 }}>Edit Article</h3>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={onCancel} disabled={saving} style={{ padding: "6px 14px", cursor: "pointer" }}>
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            style={{
              padding: "6px 14px",
              background: "#1d4ed8",
              color: "#fff",
              border: "none",
              borderRadius: 4,
              cursor: saving ? "not-allowed" : "pointer",
              opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: "#7f1d1d", color: "#fca5a5", padding: "8px 12px", borderRadius: 4, marginBottom: 12 }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ background: "#14532d", color: "#86efac", padding: "8px 12px", borderRadius: 4, marginBottom: 12 }}>
          Saved successfully!
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Title</label>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={255}
          style={{ width: "100%", padding: "8px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9" }}
        />
      </div>

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Summary</label>
        <input
          type="text"
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={500}
          style={{ width: "100%", padding: "8px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9" }}
        />
      </div>

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Body (Markdown)</label>
        <textarea
          value={bodyMarkdown}
          onChange={(e) => setBodyMarkdown(e.target.value)}
          maxLength={50000}
          rows={16}
          style={{ width: "100%", padding: "8px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9", fontFamily: "monospace", lineHeight: 1.5, resize: "vertical" }}
        />
      </div>

      <hr style={{ border: "none", borderTop: "1px solid #263041", margin: "18px 0" }} />

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Translation Language</label>
        <select
          value={lang}
          onChange={(e) => handleLangChange(e.target.value)}
          style={{ padding: "6px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9" }}
        >
          <option value="en">English</option>
          <option value="ar">Arabic</option>
          <option value="ku">Kurdish</option>
        </select>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Translation Title</label>
        <input
          type="text"
          value={transTitle}
          onChange={(e) => setTransTitle(e.target.value)}
          maxLength={255}
          style={{ width: "100%", padding: "8px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9" }}
        />
      </div>

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Translation Summary</label>
        <input
          type="text"
          value={transSummary}
          onChange={(e) => setTransSummary(e.target.value)}
          maxLength={500}
          style={{ width: "100%", padding: "8px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9" }}
        />
      </div>

      <div style={{ marginBottom: 14 }}>
        <label className="muted" style={{ display: "block", marginBottom: 4, fontSize: 12 }}>Translation Body (Markdown)</label>
        <textarea
          value={transBody}
          onChange={(e) => setTransBody(e.target.value)}
          maxLength={50000}
          rows={10}
          style={{ width: "100%", padding: "8px 10px", background: "#1e293b", border: "1px solid #2c3440", borderRadius: 4, color: "#f1f5f9", fontFamily: "monospace", lineHeight: 1.5, resize: "vertical" }}
        />
      </div>
    </div>
  );
}
