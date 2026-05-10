import { AuthRealtimeSync } from "@/components/auth/auth-realtime-sync";
import { AppShell } from "@/components/layout/app-shell";
import { requireAuth } from "@/lib/auth/require-auth";
import { QueryProvider } from "@/providers/query-provider";
import { ReactNode } from "react";

export default async function ProtectedLayout({ children }: { children: ReactNode }) {
  const { profile } = await requireAuth();
  const isStaff = profile.role === "admin" || profile.role === "super_admin";

  return (
    <QueryProvider>
      <AuthRealtimeSync userId={profile.id} isStaff={isStaff} />
      <AppShell profile={profile}>{children}</AppShell>
    </QueryProvider>
  );
}
