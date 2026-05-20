import type { AppRole } from "@/types/auth";

/** Roles that subscribe to staff RBAC broadcast + admin roster refresh. */
export const REALTIME_STAFF_ROLES: AppRole[] = [
  "super_admin",
  "admin",
  "manager",
  "team_leader",
  "editor",
];

export function isRealtimeStaffRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  const normalized = String(role).trim().toLowerCase().replace(/\s+/g, "_");
  const slug = normalized === "shop_manager" || normalized === "shop-manager" ? "shop_manager" : normalized;
  return REALTIME_STAFF_ROLES.includes(slug as AppRole);
}
