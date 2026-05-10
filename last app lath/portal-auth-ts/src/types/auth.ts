export type AppRole =
  | "agent"
  | "editor"
  | "admin"
  | "super_admin"
  | "shop_manager"
  | "manager"
  | "team_leader"
  | "employee"
  | "support"
  | "moderator";

/** All account types that can use standard employee-facing portal routes (SSR allow-list). */
export const ALL_BASIC_PORTAL_ROLES: AppRole[] = [
  "agent",
  "editor",
  "admin",
  "super_admin",
  "shop_manager",
  "manager",
  "team_leader",
  "employee",
  "support",
  "moderator",
];

export interface UserProfile {
  id: string;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  shop_id: string | null;
  /** Bumped server-side when RBAC changes; clients invalidate caches when notified. */
  permission_version?: number | null;
}
