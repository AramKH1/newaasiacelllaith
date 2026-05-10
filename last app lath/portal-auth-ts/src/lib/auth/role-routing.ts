import { AppRole } from "@/types/auth";

export function roleHome(role: AppRole) {
  if (role === "super_admin" || role === "admin") return "/admin";
  if (role === "shop_manager") return "/shop-manager";
  return "/dashboard";
}
