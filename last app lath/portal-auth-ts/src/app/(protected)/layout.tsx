import { AuthRealtimeSync } from "@/components/auth/auth-realtime-sync";
import { AppShell } from "@/components/layout/app-shell";
import { requireAuth } from "@/lib/auth/require-auth";
import { QueryProvider } from "@/providers/query-provider";
import { ReactNode } from "react";
import type { AppRole } from "@/types/auth";

const REALTIME_STAFF_ROLES: AppRole[] = ["admin", "super_admin", "manager"];

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireAuth();
  const isStaff = REALTIME_STAFF_ROLES.includes(profile.role);

  return (
    <QueryProvider>
      <AuthRealtimeSync userId={profile.id} isStaff={isStaff} />
      <AppShell profile={profile}>{children}</AppShell>
    </QueryProvider>
  );
}
