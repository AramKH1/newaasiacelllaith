import { ShopRecord, ShopStatus, ShopStatusLog } from "@/types/shop";

export const SHOP_ROW_SELECT =
  "id,code,name,shop_name,city,district,address,phone,current_status,status,services,opening_hours,notes,updated_at";

export function normalizeShopRow(row: Record<string, unknown>): ShopRecord {
  const legacyStatus = String(row.status || "").toLowerCase();
  let current = String(row.current_status || "") as ShopStatus;
  if (!["online", "issue", "maintenance", "degraded", "offline"].includes(current)) {
    current =
      legacyStatus === "busy"
        ? "degraded"
        : legacyStatus === "closed"
          ? "offline"
          : "online";
  }
  return {
    id: String(row.id),
    code: String(row.code || `SHOP-${row.id}`),
    name: String(row.name || row.shop_name || "").trim(),
    city: (row.city as string) ?? null,
    district: (row.district as string) ?? null,
    address: (row.address as string) ?? null,
    phone: (row.phone as string) ?? null,
    current_status: current,
    services: Array.isArray(row.services) ? (row.services as string[]) : [],
    opening_hours: (row.opening_hours as Record<string, unknown>) || {},
    notes: (row.notes as string) ?? null,
    updated_at: (row.updated_at as string) ?? null,
  };
}

export function normalizeShopLogRow(row: Record<string, unknown>): ShopStatusLog {
  return {
    id: Number(row.id),
    shop_id: String(row.shop_id),
    old_status: (row.old_status as ShopStatus) ?? null,
    new_status: row.new_status as ShopStatus,
    reason: String(row.reason || row.note || "") || null,
    created_at: String(row.created_at),
    changed_by: (row.changed_by as string) ?? null,
  };
}
