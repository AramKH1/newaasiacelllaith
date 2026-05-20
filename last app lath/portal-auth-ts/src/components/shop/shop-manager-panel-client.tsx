"use client";

import { useCallback, useEffect, useState } from "react";
import { ShopRecord, ShopStatus, ShopStatusLog } from "@/types/shop";

const statuses: ShopStatus[] = ["online", "issue", "maintenance", "degraded", "offline"];

export function ShopManagerPanelClient() {
  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [selectedShopId, setSelectedShopId] = useState("");
  const [shop, setShop] = useState<ShopRecord | null>(null);
  const [logs, setLogs] = useState<ShopStatusLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");

  const shopQuery = useCallback(
    (shopId?: string) => (shopId ? `?shop_id=${encodeURIComponent(shopId)}` : ""),
    [],
  );

  const load = useCallback(async (shopId?: string) => {
    setLoading(true);
    const res = await fetch(`/api/shop-manager/shop${shopQuery(shopId)}`, { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      if (Array.isArray(json.shops) && json.shops.length) {
        setShops(json.shops);
        const activeId = shopId || json.shop?.id || json.shops[0]?.id || "";
        setSelectedShopId(activeId);
      }
      setShop(json.shop);
      setLogs(json.logs || []);
      setMessage("");
    } else {
      setMessage(json.error || "Failed loading shop data.");
    }
    setLoading(false);
  }, [shopQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveOperationalData(formData: FormData) {
    if (!shop) return;
    const services = String(formData.get("services") || "")
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean);
    let openingHours: Record<string, unknown> = {};
    try {
      openingHours = JSON.parse(String(formData.get("opening_hours") || "{}"));
    } catch {
      setMessage("Opening hours must be valid JSON.");
      return;
    }
    const payload = {
      services,
      opening_hours: openingHours,
      notes: String(formData.get("notes") || ""),
      phone: String(formData.get("phone") || "") || null,
    };
    const res = await fetch(`/api/shop-manager/shop${shopQuery(shop.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setMessage(res.ok ? "Shop details updated." : json.error || "Update failed.");
    if (res.ok) setShop(json.shop);
  }

  async function changeStatus(status: ShopStatus) {
    if (!shop) return;
    const res = await fetch(`/api/shop-manager/shop${shopQuery(shop.id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, reason }),
    });
    const json = await res.json();
    setMessage(res.ok ? `Status updated to ${status}.` : json.error || "Status update failed.");
    if (res.ok) {
      setShop(json.shop);
      setReason("");
      await load(shop.id);
    }
  }

  if (loading && !shop) return <div className="card">Loading shop manager panel...</div>;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {message ? <div className="card">{message}</div> : null}

      {shops.length > 1 ? (
        <div className="card">
          <label htmlFor="shop-select" style={{ display: "block", marginBottom: 6 }}>
            Select shop ({shops.length} branches)
          </label>
          <select
            id="shop-select"
            value={selectedShopId}
            onChange={(e) => {
              const id = e.target.value;
              setSelectedShopId(id);
              void load(id);
            }}
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {shop ? (
        <>
          <div className="card">
            <h3 style={{ marginTop: 0 }}>{shop.name}</h3>
            <p className="muted">
              {shop.code || "-"} · {shop.city || "-"} {shop.district || ""}
            </p>
            <p>
              Current status: <strong>{shop.current_status}</strong>
            </p>
            <input
              placeholder="Reason for status change"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {statuses.map((s) => (
                <button key={s} type="button" onClick={() => void changeStatus(s)}>
                  Set {s}
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Operational Details</h3>
            <form action={saveOperationalData} style={{ display: "grid", gap: 8 }}>
              <input name="phone" defaultValue={shop.phone || ""} placeholder="Phone" />
              <input
                name="services"
                defaultValue={(shop.services || []).join(", ")}
                placeholder="Services (comma separated)"
              />
              <textarea
                name="opening_hours"
                defaultValue={JSON.stringify(shop.opening_hours || {}, null, 2)}
                rows={8}
                placeholder='{"sat":"09:00-18:00"}'
              />
              <textarea name="notes" defaultValue={shop.notes || ""} rows={4} placeholder="Operational notes" />
              <button type="submit">Save</button>
            </form>
          </div>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Shop Status Logs</h3>
            <div style={{ display: "grid", gap: 8 }}>
              {logs.map((log) => (
                <div key={log.id} className="card" style={{ padding: 10 }}>
                  <strong>
                    {log.old_status || "-"} → {log.new_status}
                  </strong>
                  <p className="muted">{new Date(log.created_at).toLocaleString()}</p>
                  <p>{log.reason || "No reason"}</p>
                </div>
              ))}
              {!logs.length ? <div className="muted">No status logs yet.</div> : null}
            </div>
          </div>
        </>
      ) : (
        <div className="card">No shop data available.</div>
      )}
    </div>
  );
}
