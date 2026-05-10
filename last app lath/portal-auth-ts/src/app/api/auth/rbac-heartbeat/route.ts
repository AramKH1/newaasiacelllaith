import { requireAuthForApi } from "@/lib/auth/require-auth";
import {
  computePropagationLagMs,
  type RbacDeriveLiveRow,
  type RbacProjectionConsistency,
  type RbacProjectionPublic,
} from "@/lib/auth/rbac-projection-types";
import { rbacDiagLogServer, rbacSyncDiagServerEnabled } from "@/lib/rbac/rbac-sync-diagnostic";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { NextResponse } from "next/server";

function normalizeConsistency(s: unknown): RbacProjectionConsistency {
  if (s === "lagging" || s === "stuck" || s === "healthy") return s;
  if (s === "synced" || s === "unknown") return "healthy";
  return "healthy";
}

/**
 * RBAC freshness: authoritative `permission_version` from verified profile loader.
 * `projection.*` comes from derive_live — purely DB-derived (profiles + rbac_outbox + ACK); not used for authorization.
 */
export async function GET(request: Request) {
  const auth = await requireAuthForApi(request);
  if (!auth.ok) return auth.response;

  const pv = Number(auth.profile.permission_version ?? 0);

  const supabase = await createSupabaseServerClient();
  const { data: liveRaw, error: liveErr } = await supabase.rpc("service_rbac_projection_derive_live", {
    p_target: auth.userId,
  });

  let effectiveVersionFromRpc: number | undefined;
  if (rbacSyncDiagServerEnabled()) {
    const { data: effRaw } = await supabase.rpc("get_effective_permissions", { p_target: auth.userId });
    const ver = typeof effRaw === "object" && effRaw !== null ? Number((effRaw as { version?: unknown }).version) : Number.NaN;
    effectiveVersionFromRpc = Number.isFinite(ver) ? ver : undefined;
    rbacDiagLogServer("rbac_heartbeat_tick", {
      user_id: auth.userId,
      profile_permission_version: pv,
      effective_rpc_version: effectiveVersionFromRpc,
      derive_live_ok: !liveErr,
      derive_live_error: liveErr?.message ?? null,
    });
    if (
      effectiveVersionFromRpc !== undefined &&
      effectiveVersionFromRpc !== pv
    ) {
      rbacDiagLogServer("rbac_version_mismatch_profile_vs_get_effective", {
        user_id: auth.userId,
        profile_permission_version: pv,
        effective_rpc_version: effectiveVersionFromRpc,
      });
    }
  }

  const live = liveErr ? null : ((liveRaw ?? null) as RbacDeriveLiveRow | null);

  const eff = live
    ? Number(
        live.effective_permission_version ??
          live.projection_permission_version ??
          live.profile_permission_version ??
          pv,
      )
    : pv;
  const status: RbacProjectionConsistency = live ? normalizeConsistency(live.consistency_status) : "healthy";

  const { data: row } = await supabase
    .from("rbac_projection_state")
    .select("last_processed_event_time,lagging_since")
    .eq("user_id", auth.userId)
    .maybeSingle();

  const projection: RbacProjectionPublic = {
    profile_permission_version: pv,
    projection_permission_version: eff,
    consistency_status: status,
    last_processed_event_time: row?.last_processed_event_time ?? null,
    lagging_since: row?.lagging_since ?? null,
    derived_propagation_lag_ms: computePropagationLagMs({
      consistency_status: status,
      lagging_since: row?.lagging_since,
      derived_lag_ms: live?.derived_lag_ms,
    }),
    pending_outbox_for_user:
      typeof live?.pending_outbox_for_user === "number" ? live.pending_outbox_for_user : undefined,
  };

  const body: Record<string, unknown> = {
    permission_version: pv,
    role: auth.profile.role,
    user_id: auth.userId,
    projection,
    projection_derive_live: live,
    projection_derive_error: liveErr?.message ?? null,
  };

  if (rbacSyncDiagServerEnabled()) {
    body.rbac_diag = {
      effective_rpc_version: effectiveVersionFromRpc,
      profile_row_permission_version: pv,
      profile_vs_effective_version_match:
        effectiveVersionFromRpc === undefined ? null : effectiveVersionFromRpc === pv,
    };
  }

  return NextResponse.json(body, { headers: { "Cache-Control": "no-store, must-revalidate" } });
}
