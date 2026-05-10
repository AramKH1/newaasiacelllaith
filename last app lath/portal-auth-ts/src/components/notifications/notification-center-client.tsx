"use client";

import { useEffect, useState } from "react";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
};

export function NotificationCenterClient() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [msg, setMsg] = useState("");

  async function load() {
    const res = await fetch("/api/notifications", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) setItems(json.notifications ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function markRead(id: string) {
    const res = await fetch(`/api/notifications/${id}/read`, { method: "POST" });
    const json = await res.json();
    setMsg(res.ok ? "Marked as read." : json.error || "Failed");
    await load();
  }

  return (
    <div style={{ display: "grid", gap: 10 }}>
      {msg ? <div className="card">{msg}</div> : null}
      {items.map((n) => (
        <div key={n.id} className="card" style={{ opacity: n.is_read ? 0.75 : 1 }}>
          <strong>{n.title}</strong>
          <p className="muted">{n.type} · {new Date(n.created_at).toLocaleString()}</p>
          <p>{n.body || ""}</p>
          {!n.is_read ? (
            <button type="button" onClick={() => void markRead(n.id)}>Mark as read</button>
          ) : (
            <span className="muted">Read</span>
          )}
        </div>
      ))}
      {!items.length ? <div className="card muted">No notifications.</div> : null}
    </div>
  );
}

