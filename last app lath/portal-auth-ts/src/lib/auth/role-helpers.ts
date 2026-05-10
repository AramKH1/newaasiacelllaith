import { AppRole } from "@/types/auth";

export function canAccessAdmin(role: AppRole) {
  return role === "admin" || role === "super_admin";
}

export function canAccessEditor(role: AppRole) {
  return role === "editor" || canAccessAdmin(role);
}

export function canAccessShopManager(role: AppRole) {
  return role === "shop_manager" || canAccessAdmin(role);
}
