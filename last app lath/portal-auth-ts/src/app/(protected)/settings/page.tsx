import { requireAuth } from "@/lib/auth/require-auth";
import { ALL_BASIC_PORTAL_ROLES } from "@/types/auth";
import { PageHeader } from "@/components/ui/page-header";

export default async function SettingsPage() {
  const { profile } = await requireAuth(ALL_BASIC_PORTAL_ROLES);

  return (
    <div>
      <PageHeader title="Settings" subtitle="Account and UI preferences." />
      <div className="card">
        <h3>Account</h3>
        <p>Name: {profile.full_name || "-"}</p>
        <p>Email: {profile.email || "-"}</p>
        <p>Role: {profile.role}</p>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <h3>Preferences</h3>
        <p className="muted">Only UI preferences should be persisted in local storage.</p>
      </div>
    </div>
  );
}
