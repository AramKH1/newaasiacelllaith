/** Temporary structured logs for session/profile hydration debugging. Enable with PORTAL_AUTH_DIAG=1 on the server. */
export function portalAuthDiagServerEnabled(): boolean {
  const v = process.env.PORTAL_AUTH_DIAG?.trim().toLowerCase();
  return v === "1" || v === "true";
}

export function portalAuthDiagLog(source: string, payload: Record<string, unknown>): void {
  if (!portalAuthDiagServerEnabled()) return;
  console.log(
    JSON.stringify({
      tag: "portal_auth_session",
      ts: new Date().toISOString(),
      source,
      ...payload,
    }),
  );
}
