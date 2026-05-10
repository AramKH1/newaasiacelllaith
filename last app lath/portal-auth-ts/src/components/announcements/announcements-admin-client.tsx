"use client";

import { useEffect, useState } from "react";
import type { AppRole } from "@/types/auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";

type Ann = {
  id: string;
  title: string;
  body: string;
  level: "info" | "campaign" | "critical";
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  target_roles: string[];
  display_on: "ticker" | "announcements" | "both";
};

const roles: AppRole[] = ALL_BASIC_PORTAL_ROLES;

export function AnnouncementsAdminClient() {
  const [items, setItems] = useState<Ann[]>([]);
  const [msg, setMsg] = useState("");

  async function load() {
    const res = await fetch("/api/announcements?limit=100", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) setItems(json.announcements ?? []);
  }

  useEffect(() => {
    void load();
  }, []);

  async function save(formData: FormData) {
    const id = String(formData.get("id") || "");
    const targetRoles = formData.getAll("target_roles").map(String);
    const payload = {
      id: id || undefined,
      title: String(formData.get("title") || ""),
      body: String(formData.get("body") || ""),
      level: String(formData.get("level") || "info"),
      is_active: formData.get("is_active") === "on",
      starts_at: String(formData.get("starts_at") || "") || null,
      ends_at: String(formData.get("ends_at") || "") || null,
      display_on: String(formData.get("display_on") || "both"),
      target_roles: targetRoles,
    };
    const res = await fetch("/api/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setMsg(res.ok ? "Saved announcement." : json.error || "Save failed");
    await load();
  }

  async function remove(id: string) {
    const res = await fetch(`/api/announcements/${id}`, { method: "DELETE" });
    const json = await res.json();
    setMsg(res.ok ? "Deleted announcement." : json.error || "Delete failed");
    await load();
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {msg ? <div className="card">{msg}</div> : null}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Create / Update Announcement</h3>
        <form action={save} style={{ display: "grid", gap: 8 }}>
          <input name="id" placeholder="Announcement ID (optional for update)" />
          <input name="title" placeholder="Title" required />
          <textarea name="body" placeholder="Body" rows={4} required />
          <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(4,minmax(0,1fr))" }}>
            <select name="level" defaultValue="info">
              <option value="info">info</option>
              <option value="campaign">campaign</option>
              <option value="critical">critical</option>
            </select>
            <select name="display_on" defaultValue="both">
              <option value="both">both</option>
              <option value="ticker">ticker</option>
              <option value="announcements">announcements</option>
            </select>
            <input name="starts_at" placeholder="starts_at ISO (optional)" />
            <input name="ends_at" placeholder="ends_at ISO (optional)" />
          </div>
          <label><input type="checkbox" name="is_active" defaultChecked /> active</label>
          <div className="card" style={{ padding: 8 }}>
            <strong>Target roles (empty = all):</strong>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6 }}>
              {roles.map((r) => (
                <label key={r}><input type="checkbox" name="target_roles" value={r} /> {r}</label>
              ))}
            </div>
          </div>
          <button type="submit">Save</button>
        </form>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Current Announcements</h3>
        <div style={{ display: "grid", gap: 8 }}>
          {items.map((a) => (
            <div key={a.id} className="card" style={{ padding: 10 }}>
              <strong>{a.title}</strong>
              <p className="muted">
                {a.level} · {a.is_active ? "active" : "inactive"} · {a.display_on}
              </p>
              <p>{a.body}</p>
              <p className="muted">targets: {(a.target_roles || []).join(", ") || "all roles"}</p>
              <button type="button" onClick={() => void remove(a.id)}>Delete</button>
            </div>
          ))}
          {!items.length ? <div className="muted">No announcements.</div> : null}
        </div>
      </div>
    </div>
  );
}

