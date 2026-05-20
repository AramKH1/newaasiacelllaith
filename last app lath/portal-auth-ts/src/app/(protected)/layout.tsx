import { AuthRealtimeSync } from "@/components/auth/auth-realtime-sync";
import { RealtimeSyncProvider } from "@/components/realtime/realtime-sync-provider";
import { AppShell } from "@/components/layout/app-shell";
import { requireAuth } from "@/lib/auth/require-auth";
import { QueryProvider } from "@/providers/query-provider";
import { ReactNode } from "react";
import { isRealtimeStaffRole } from "@/lib/auth/realtime-staff-roles";

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireAuth();
  const isStaff = isRealtimeStaffRole(profile.role);

  return (
    <QueryProvider>
      <AuthRealtimeSync userId={profile.id} isStaff={isStaff} />
      <RealtimeSyncProvider />
      <AppShell profile={profile}>{children}</AppShell>
    </QueryProvider>
  );
}
