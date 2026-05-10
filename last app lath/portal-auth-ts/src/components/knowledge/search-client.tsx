"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArticleCard } from "@/components/knowledge/article-card";

type SearchItem = {
  id: string;
  code: string | null;
  title: string | null;
  summary: string | null;
  status: string | null;
  updated_at: string | null;
  rank_score: number;
};

type Category = { id: string; name: string };
type Domain = { id: string; name: string };

type Props = {
  initialQ: string;
  categories: Category[];
  domains: Domain[];
};

export function SearchClient({ initialQ, categories, domains }: Props) {
  const [q, setQ] = useState(initialQ);
  const [lang, setLang] = useState("en");
  const [status, setStatus] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [domainId, setDomainId] = useState("");
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SearchItem[]>([]);
  const [meta, setMeta] = useState<{ resultCount: number; durationMs: number; hasResults: boolean } | null>(null);
  const [error, setError] = useState("");

  const queryString = useMemo(() => {
    const p = new URLSearchParams();
    p.set("q", q);
    p.set("lang", lang);
    if (status) p.set("status", status);
    if (categoryId) p.set("category_id", categoryId);
    if (domainId) p.set("domain_id", domainId);
    p.set("page", "1");
    p.set("pageSize", "20");
    return p.toString();
  }, [q, lang, status, categoryId, domainId]);

  const run = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/kb/search?${queryString}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Search failed");
      setItems(json.items || []);
      setMeta(json.meta || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => {
    void run();
  }, [run]);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="card" style={{ display: "grid", gap: 8 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title/body/tags/category..." />
        <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(4,minmax(0,1fr))" }}>
          <select value={lang} onChange={(e) => setLang(e.target.value)}>
            <option value="en">English</option>
            <option value="ar">Arabic</option>
            <option value="ku">Kurdish</option>
          </select>
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="in_review">In review</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select value={domainId} onChange={(e) => setDomainId(e.target.value)}>
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <button type="button" onClick={() => void run()}>
          {loading ? "Searching..." : "Search"}
        </button>
      </div>

      {error ? <div className="card" style={{ color: "#fca5a5" }}>{error}</div> : null}
      {meta ? (
        <div className="card muted">
          {meta.resultCount} results in {meta.durationMs} ms
          {!meta.hasResults ? " · zero-result query logged" : ""}
        </div>
      ) : null}

      <div style={{ display: "grid", gap: 12 }}>
        {items.map((article) => (
          <div key={article.id}>
            <ArticleCard article={article} />
            <div className="muted" style={{ marginTop: 4 }}>Rank: {Number(article.rank_score || 0).toFixed(4)}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
