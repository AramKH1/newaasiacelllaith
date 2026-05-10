export type AppRole = "agent" | "editor" | "admin" | "super_admin" | "shop_manager";

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  shop_id: string | null;
  /** Bumped server-side when RBAC changes; clients invalidate caches when notified. */
  permission_version?: number | null;
}
