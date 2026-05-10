/**
 * RBAC projection layer — UI/observability only.
 * Prefer `service_rbac_projection_derive_live` payload (DB-derived); never use for authorization.
 */
export type RbacProjectionConsistency = "healthy" | "lagging" | "stuck";

export type RbacProjectionPublic = {
  profile_permission_version: number;
  /** Effective projection depth from deterministic source selection (queue vs profile). */
  projection_permission_version: number;
  consistency_status: RbacProjectionConsistency;
  last_processed_event_time: string | null;
  lagging_since: string | null;
  /** Derived from profiles.rbac_authority_revision_at ∪ last dispatch ∪ last_processed (when available server-side). */
  derived_propagation_lag_ms: number | null;
  pending_outbox_for_user?: number;
};

/** Live payloads may omit timestamps until a projection row exists. */
export type RbacDeriveLiveRow = Partial<RbacProjectionPublic> & {
  effective_permission_version?: number;
  derived_lag_ms?: number | string | null;
  pending_outbox_for_user?: number;
  consistency_status?: string;
};

export function computePropagationLagMs(row: {
  consistency_status?: RbacProjectionConsistency | string;
  lagging_since?: string | null;
  derived_lag_ms?: number | string | null;
}): number | null {
  const raw = row.derived_lag_ms;
  if (raw != null && raw !== "") {
    const n = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(n) && n > 0) return n;
  }
  if (row.consistency_status !== "lagging" || !row.lagging_since) return null;
  const t = Date.parse(row.lagging_since);
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Date.now() - t);
}
