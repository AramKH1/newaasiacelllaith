import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";
import { ShopManagerPanelClient } from "@/components/shop/shop-manager-panel-client";

export default async function ShopManagerPage() {
  await requireAuth(["shop_manager", "admin", "super_admin", "manager"]);

  return (
    <div>
      <PageHeader title="Shop Manager Panel" subtitle="Store status and operational actions for your assigned shop." />
      <ShopManagerPanelClient />
    </div>
  );
}
