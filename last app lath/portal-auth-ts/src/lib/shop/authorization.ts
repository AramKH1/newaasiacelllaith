import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppRole } from "@/types/auth";

export type ShopManagerContext = {
  userId: string;
  role: AppRole;
  managedShopId: string;
};

export async function resolveShopManagerContext(): Promise<ShopManagerContext> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Unauthorized");

  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("id,role,shop_id")
    .eq("id", user.id)
    .single();

  if (!profile) throw new Error("Unauthorized");
  const role = profile.role as AppRole;
  if (!["shop_manager", "admin", "super_admin"].includes(role)) {
    throw new Error("Forbidden");
  }

  if (role === "shop_manager" && !profile.shop_id) {
    throw new Error("Shop manager is not linked to any shop.");
  }

  return {
    userId: user.id,
    role,
    managedShopId: String(profile.shop_id || ""),
  };
}

export function canManageShop(role: AppRole, managedShopId: string, targetShopId: string) {
  if (role === "admin" || role === "super_admin") return true;
  return role === "shop_manager" && managedShopId === targetShopId;
}
