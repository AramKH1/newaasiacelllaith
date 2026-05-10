"use client";

import { useEffect, useState } from "react";

type QueueItem = {
  id: string;
  code: string;
  title: string;
  summary: string | null;
  status: string;
  updated_at: string;
};

export function ReviewQueueClient({ canPublish }: { canPublish: boolean }) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [message, setMessage] = useState("");

  async function load() {
    const res = await fetch("/api/kb/review-queue", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) setItems(json.queue ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function publish(articleId: string) {
    const res = await fetch(`/api/kb/articles/${articleId}/publish`, { method: "POST" });
    const json = await res.json();
    setMessage(res.ok ? "Article published." : json.error || "Publish failed");
    await load();
  }

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Review Queue</h3>
      {message ? <p>{message}</p> : null}
      <div style={{ display: "grid", gap: 8 }}>
        {items.map((item) => (
          <div key={item.id} className="card" style={{ padding: 10 }}>
            <strong>{item.title}</strong>
            <p className="muted">
              {item.code} · {item.status} · {new Date(item.updated_at).toLocaleString()}
            </p>
            <p>{item.summary || "No summary."}</p>
            {canPublish ? (
              <button type="button" onClick={() => void publish(item.id)}>
                Publish
              </button>
            ) : null}
          </div>
        ))}
        {!items.length ? <div className="muted">No items in review queue.</div> : null}
      </div>
    </div>
  );
}
