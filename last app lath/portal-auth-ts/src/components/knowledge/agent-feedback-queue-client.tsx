"use client";

import { useCallback, useEffect, useState } from "react";

type FeedbackRow = {
  id: number;
  article_id: number | null;
  feedback_type: string | null;
  status: string | null;
  comment: string | null;
  user_id: string | null;
  created_at: string | null;
  metadata: Record<string, unknown> | null;
};

function metaArticleCode(m: Record<string, unknown> | null | undefined): string {
  if (!m || typeof m !== "object") return "";
  const c = m.article_code;
  return typeof c === "string" ? c : "";
}

export function AgentFeedbackQueueClient() {
  const [items, setItems] = useState<FeedbackRow[]>([]);
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState("");
  const [editStatus, setEditStatus] = useState("pending");
  const [statusFilter, setStatusFilter] = useState("all");

  const load = useCallback(async () => {
    setMessage("");
    const res = await fetch("/api/kb/article-feedback?limit=80", { cache: "no-store", credentials: "include" });
    const json = (await res.json()) as { items?: FeedbackRow[]; error?: string };
    if (!res.ok) {
      setMessage(json.error || `Failed to load (${res.status})`);
      setItems([]);
      return;
    }
    setItems(json.items ?? []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = window.setInterval(() => {
      void load();
    }, 7000);
    return () => window.clearInterval(t);
  }, [load]);

  async function saveEdit(id: number) {
    setMessage("");
    const res = await fetch(`/api/kb/article-feedback/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ comment: editText, status: editStatus }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error || "Update failed");
      return;
    }
    setEditingId(null);
    setEditText("");
    await load();
  }

  async function rejectRow(id: number) {
    setMessage("");
    const res = await fetch(`/api/kb/article-feedback/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "rejected" }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error || "Reject failed");
      return;
    }
    if (editingId === id) {
      setEditingId(null);
      setEditText("");
      setEditStatus("pending");
    }
    await load();
  }

  async function resolveRow(id: number) {
    setMessage("");
    const res = await fetch(`/api/kb/article-feedback/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ status: "resolved" }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error || "Resolve failed");
      return;
    }
    await load();
  }

  async function removeRow(id: number) {
    if (!window.confirm("Remove this feedback item?")) return;
    setMessage("");
    const res = await fetch(`/api/kb/article-feedback/${id}`, { method: "DELETE", credentials: "include" });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error || "Delete failed");
      return;
    }
    if (editingId === id) {
      setEditingId(null);
      setEditText("");
    }
    await load();
  }
  const filteredItems = items.filter((r) =>
    statusFilter === "all" ? true : (r.status || "pending").toLowerCase() === statusFilter,
  );

  return (
    <div className="card" style={{ marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h3 style={{ margin: 0 }}>Agent feedback queue</h3>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <label style={{ fontSize: 12, color: "var(--muted, #666)" }}>Status</label>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ height: 30 }}>
            <option value="all">All</option>
            <option value="pending">Pending</option>
            <option value="in_review">In review</option>
            <option value="rejected">Rejected</option>
            <option value="resolved">مكتمل</option>
          </select>
          <button type="button" onClick={() => void load()}>
            Refresh
          </button>
        </div>
      </div>
      <p className="muted" style={{ marginTop: 8, marginBottom: 12 }}>
        Notes from agents on articles. Edit the text or remove noise items.
      </p>
      {message ? <div className="card" style={{ marginBottom: 10 }}>{message}</div> : null}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border, #e5e5e5)" }}>
              <th style={{ padding: "8px 6px" }}>Article</th>
              <th style={{ padding: "8px 6px" }}>Type</th>
              <th style={{ padding: "8px 6px" }}>Comment</th>
              <th style={{ padding: "8px 6px" }}>Status</th>
              <th style={{ padding: "8px 6px" }}>Date</th>
              <th style={{ padding: "8px 6px" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredItems.map((r) => {
              const meta = (r.metadata && typeof r.metadata === "object" ? r.metadata : {}) as Record<string, unknown>;
              const code = metaArticleCode(meta) || (r.article_id != null ? `#${r.article_id}` : "—");
              return (
                <tr key={r.id} style={{ borderBottom: "1px solid var(--border, #eee)" }}>
                  <td style={{ padding: "8px 6px", fontFamily: "monospace", fontSize: 12 }}>{code}</td>
                  <td style={{ padding: "8px 6px" }}>{r.feedback_type || "—"}</td>
                  <td style={{ padding: "8px 6px", maxWidth: 320 }}>
                    {editingId === r.id ? (
                      <textarea
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        rows={3}
                        style={{ width: "100%", boxSizing: "border-box" }}
                      />
                    ) : (
                      <span style={{ whiteSpace: "pre-wrap" }}>{r.comment || "—"}</span>
                    )}
                  </td>
                  <td style={{ padding: "8px 6px", whiteSpace: "nowrap", fontSize: 12 }}>
                    {r.status === "resolved" ? "مكتمل" : r.status || "pending"}
                  </td>
                  <td style={{ padding: "8px 6px", fontSize: 12, whiteSpace: "nowrap" }}>
                    {r.created_at ? new Date(r.created_at).toLocaleString() : "—"}
                  </td>
                  <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }}>
                    {editingId === r.id ? (
                      <>
                        <button type="button" style={{ marginRight: 6 }} onClick={() => void saveEdit(r.id)}>
                          Save
                        </button>
                        <button
                          type="button"
                          style={{ marginRight: 6 }}
                          onClick={() => {
                            setEditingId(null);
                            setEditText("");
                            setEditStatus("pending");
                          }}
                        >
                          Cancel
                        </button>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value)}
                          style={{ height: 30 }}
                        >
                          <option value="pending">pending</option>
                          <option value="in_review">in_review</option>
                          <option value="rejected">rejected</option>
                          <option value="resolved">resolved</option>
                        </select>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          style={{ marginRight: 6 }}
                          onClick={() => {
                            setEditingId(r.id);
                            setEditText(r.comment || "");
                            setEditStatus(r.status || "pending");
                          }}
                        >
                          Edit
                        </button>
                        <button type="button" style={{ marginRight: 6 }} onClick={() => void rejectRow(r.id)}>
                          Reject
                        </button>
                        <button type="button" style={{ marginRight: 6 }} onClick={() => void resolveRow(r.id)}>
                          Solve
                        </button>
                        <button type="button" onClick={() => void removeRow(r.id)}>
                          Remove
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!filteredItems.length && !message ? <div className="muted">No feedback yet.</div> : null}
    </div>
  );
}
