"use client";

import { useEffect, useMemo, useState } from "react";

type AuditLogRow = {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
};

export function AuditLogClient() {
  const [q, setQ] = useState("");
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [actorId, setActorId] = useState("");
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState("");

  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (entityType) p.set("entity_type", entityType);
    if (action) p.set("action", action);
    if (actorId) p.set("actor_id", actorId);
    p.set("limit", "100");
    return p.toString();
  }, [q, entityType, action, actorId]);

  async function load() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/admin/audit?${query}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) setError(json.error || "Failed loading logs");
    else setLogs(json.logs || []);
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [query]);

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div className="card" style={{ display: "grid", gap: 8 }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search action/entity/id..." />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", gap: 8 }}>
          <input value={entityType} onChange={(e) => setEntityType(e.target.value)} placeholder="entity_type" />
          <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="action" />
          <input value={actorId} onChange={(e) => setActorId(e.target.value)} placeholder="actor_id" />
        </div>
        <button type="button" onClick={() => void load()}>
          {loading ? "Loading..." : "Refresh"}
        </button>
        <button
          type="button"
          onClick={async () => {
            const res = await fetch("/api/admin/audit/verify", { cache: "no-store" });
            const json = await res.json();
            if (!res.ok) {
              setVerifyMsg(json.error || "Verification failed");
              return;
            }
            setVerifyMsg(
              json.ok
                ? `Integrity OK · checked ${json.checked} entries`
                : `Integrity FAILED · mismatches: ${json.mismatches?.length || 0}`,
            );
          }}
        >
          Verify Integrity
        </button>
        {verifyMsg ? <div className="muted">{verifyMsg}</div> : null}
      </div>

      {error ? <div className="card" style={{ color: "#fca5a5" }}>{error}</div> : null}

      <div style={{ display: "grid", gap: 10 }}>
        {logs.map((log) => (
          <div key={log.id} className="card">
            <strong>{log.action}</strong>
            <p className="muted">
              {log.entity_type} {log.entity_id ? `(${log.entity_id})` : ""} · {new Date(log.created_at).toLocaleString()}
            </p>
            <p className="muted">actor: {log.actor_id || "-"} · ip: {log.ip || "-"} </p>
            <details>
              <summary>Changes</summary>
              <pre style={{ whiteSpace: "pre-wrap" }}>
                {JSON.stringify({ old: log.old_data, newer: log.new_data, meta: log.metadata }, null, 2)}
              </pre>
            </details>
          </div>
        ))}
        {!logs.length ? <div className="card muted">No audit logs found.</div> : null}
      </div>
    </div>
  );
}

