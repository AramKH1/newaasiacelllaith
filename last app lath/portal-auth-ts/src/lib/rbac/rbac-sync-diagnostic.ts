/** Server + build-time guard for structured RBAC propagation logs. */
export function rbacSyncDiagServerEnabled(): boolean {
  const v = process.env.PORTAL_RBAC_SYNC_DIAG?.trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

export function rbacDiagLogServer(source: string, payload: Record<string, unknown>): void {
  if (!rbacSyncDiagServerEnabled()) return;
  console.log(
    JSON.stringify({
      tag: "portal_rbac_sync",
      layer: "server",
      source,
      ts: new Date().toISOString(),
      ...payload,
    }),
  );
}
