import { requireAuth } from "@/lib/auth/require-auth";
import { PageHeader } from "@/components/ui/page-header";

export default async function ShopManagerLoginPage() {
  await requireAuth(["shop_manager", "admin", "super_admin", "manager"]);

  return (
    <div>
      <PageHeader title="Shop Manager Login / Panel Access" subtitle="Role already verified from Supabase profile." />
      <div className="card">
        <p>No local pin or localStorage role switch is used.</p>
        <p>Access is controlled by authenticated session + database role + RLS.</p>
      </div>
    </div>
  );
}
