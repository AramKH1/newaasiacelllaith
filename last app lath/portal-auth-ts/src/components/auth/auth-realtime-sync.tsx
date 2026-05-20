"use client";

import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { authQueryKeys } from "@/lib/query/auth-query-keys";
import { RBAC_STAFF_CHANNEL, rbacUserChannelName } from "@/lib/realtime/broadcast-rbac";
import { useQueryClient } from "@tanstack/react-query";
import type { RbacProjectionPublic } from "@/lib/auth/rbac-projection-types";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const TAB_AUTH_CHANNEL = "portal-rbac-tab-sync";
const RBAC_SLOW_POLL_MS = 120_000;
const RBAC_FAST_POLL_MS = 30_000;
const RBAC_DEBOUNCE_MS = 150;

const STORAGE_KEY_PREFIX = "portal_rbac_pv_";

type RbacBroadcastPayload = {
  permission_version?: number;
  user_id?: string;
  ts?: string;
  type?: string;
};

export function rbacVersionStorageKey(userId: string) {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function notifyAuthzTabsAcrossWindows() {
  try {
    const bc = new BroadcastChannel(TAB_AUTH_CHANNEL);
    bc.postMessage({ type: "rbac-schedule-sync" });
    bc.close();
  } catch {
    /** unsupported */
  }
}

function unwrapBroadcastPayload(msg: unknown): RbacBroadcastPayload | null {
  if (!msg || typeof msg !== "object") return null;
  const o = msg as Record<string, unknown>;
  const inner = o.payload as Record<string, unknown> | undefined;
  const p = (inner ?? o) as RbacBroadcastPayload;
  return typeof p === "object" ? p : null;
}

function isRealtimeChannelDown(status: string) {
  return status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED";
}

export function AuthRealtimeSync({ userId, isStaff }: { userId: string; isStaff: boolean }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  /** Non-authoritative propagation advisory from heartbeat (`lagging` = Realtime/outbox catching up). */
  const [propagationAdvisory, setPropagationAdvisory] = useState<RbacProjectionPublic | null>(null);
  const lastPendingBucketRef = useRef<"empty" | "non_empty" | null>(null);

  useEffect(() => {
    setPropagationAdvisory(null);
    lastPendingBucketRef.current = null;
  }, [userId]);

  const baselinePvRef = useRef<number>(Number.NaN);
  const realtimeHealthyRef = useRef(false);
  /** Avoid Node `Timeout` vs DOM `number` mismatch under Next.js typechecking. */
  const debounceRef = useRef<number | null>(null);

  const flushBaselineToStorage = useCallback(
    (v: number) => {
      try {
        sessionStorage.setItem(rbacVersionStorageKey(userId), String(v));
      } catch {
        /** quota */
      }
    },
    [userId],
  );

  const rbacDiagClientEnabled =
    typeof process !== "undefined" && process.env.NEXT_PUBLIC_PORTAL_RBAC_SYNC_DIAG === "1";

  /** Admin lists use observers (invalidate works). Authorization had no observers — prefetch actually hits `/api/auth/authorization`. */
  const refreshDerivedAuthCaches = useCallback(() => {
    void queryClient.prefetchQuery({
      queryKey: authQueryKeys.authorization(userId),
      queryFn: async () => {
        const res = await fetch("/api/auth/authorization", { credentials: "include", cache: "no-store" });
        if (!res.ok) throw new Error(`authorization ${res.status}`);
        return (await res.json()) as Record<string, unknown>;
      },
      staleTime: 30_000,
    });
    queryClient.invalidateQueries({ queryKey: authQueryKeys.adminUsers() });
    queryClient.invalidateQueries({ queryKey: authQueryKeys.adminRoleHistory() });
  }, [queryClient, userId]);

  /**
   * Single debounced entry for server-side data refresh.
   * `pingPeers` false for BroadcastChannel — prevents tab↔tab ping-pong loops while still refreshing each tab once.
   */
  const scheduleCoordinator = useCallback(
    (opts?: { knownPermissionVersion?: number; pingPeers?: boolean }) => {
      const pingPeers = opts?.pingPeers !== false;

      if (opts?.knownPermissionVersion != null && Number.isFinite(Number(opts.knownPermissionVersion))) {
        const v = Number(opts.knownPermissionVersion);
        baselinePvRef.current = v;
        flushBaselineToStorage(v);
      }

      if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
      debounceRef.current = window.setTimeout(() => {
        debounceRef.current = null;
        if (rbacDiagClientEnabled) {
          console.log(
            JSON.stringify({
              tag: "portal_rbac_sync",
              layer: "client",
              source: "scheduleCoordinator",
              ts: new Date().toISOString(),
              userId,
              knownPermissionVersion: opts?.knownPermissionVersion ?? null,
              pingPeers,
            }),
          );
        }
        refreshDerivedAuthCaches();
        router.refresh();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("portal-rbac-ui-refresh"));
        }
        if (pingPeers) notifyAuthzTabsAcrossWindows();
      }, RBAC_DEBOUNCE_MS) as unknown as number;
    },
    [flushBaselineToStorage, rbacDiagClientEnabled, refreshDerivedAuthCaches, router, userId],
  );

  const runHeartbeatProbe = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/rbac-heartbeat", { cache: "no-store", credentials: "include" });
      if (!res.ok) return;
      const j = (await res.json()) as {
        permission_version?: number;
        projection?: RbacProjectionPublic;
      };
      const v = Number(j.permission_version ?? 0);
      if (j.projection) {
        const next = j.projection;
        const bucket: "empty" | "non_empty" =
          typeof next.pending_outbox_for_user === "number" && next.pending_outbox_for_user > 0
            ? "non_empty"
            : "empty";
        const prevBucket = lastPendingBucketRef.current;

        // UI stability contract: only switch status on deterministic queue-boundary transitions.
        setPropagationAdvisory((prev) => {
          if (!prev || prevBucket == null || prevBucket !== bucket) {
            lastPendingBucketRef.current = bucket;
            return next;
          }
          return {
            ...prev,
            profile_permission_version: next.profile_permission_version,
            projection_permission_version: next.projection_permission_version,
            derived_propagation_lag_ms: next.derived_propagation_lag_ms,
            pending_outbox_for_user: next.pending_outbox_for_user,
            last_processed_event_time: next.last_processed_event_time,
            lagging_since: next.lagging_since,
          };
        });
      }
      flushBaselineToStorage(v);

      const stored = baselinePvRef.current;
      if (!Number.isFinite(stored)) {
        baselinePvRef.current = v;
        return;
      }

      if (v !== stored) {
        scheduleCoordinator({ knownPermissionVersion: v, pingPeers: true });
      }
    } catch {
      /** ignore */
    }
  }, [flushBaselineToStorage, scheduleCoordinator]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(rbacVersionStorageKey(userId));
      if (raw != null && raw !== "") baselinePvRef.current = Number(raw);
    } catch {
      /** ignore */
    }
  }, [userId]);

  useEffect(() => {
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(TAB_AUTH_CHANNEL);
      bc.onmessage = () => scheduleCoordinator({ pingPeers: false });
    } catch {
      bc = null;
    }

    const supabase = createSupabaseBrowserClient();
    const onRbacBroadcast = (msg: unknown) => {
      const p = unwrapBroadcastPayload(msg);
      const pv =
        p?.permission_version != null && Number.isFinite(Number(p.permission_version))
          ? Number(p.permission_version)
          : undefined;
      scheduleCoordinator(
        pv != null ? { knownPermissionVersion: pv, pingPeers: true } : { pingPeers: true },
      );
    };

    const userChannel = supabase.channel(rbacUserChannelName(userId), {
      config: { broadcast: { self: true } },
    });
    userChannel.on("broadcast", { event: "permission_updated" }, onRbacBroadcast);
    userChannel.on("broadcast", { event: "user_updated" }, onRbacBroadcast);
    userChannel.subscribe((status) => {
      realtimeHealthyRef.current = status === "SUBSCRIBED";
      if (isRealtimeChannelDown(status)) {
        realtimeHealthyRef.current = false;
        void runHeartbeatProbe();
      }
    });

    const channels = [userChannel];
    if (isStaff) {
      const staffChannel = supabase.channel(RBAC_STAFF_CHANNEL, {
        config: { broadcast: { self: true } },
      });
      staffChannel.on("broadcast", { event: "admin_refresh" }, onRbacBroadcast);
      staffChannel.on("broadcast", { event: "permission_updated" }, onRbacBroadcast);
      staffChannel.subscribe((status) => {
        if (isRealtimeChannelDown(status)) void runHeartbeatProbe();
      });
      channels.push(staffChannel);
    }

    return () => {
      bc?.close();
      channels.forEach((c) => void supabase.removeChannel(c));
    };
  }, [userId, isStaff, scheduleCoordinator, runHeartbeatProbe]);

  useEffect(() => {
    let pollAbort = false;

    let timeoutId: number | null = null;

    const scheduleRecursive = () => {
      if (pollAbort) return;
      const delay = realtimeHealthyRef.current ? RBAC_SLOW_POLL_MS : RBAC_FAST_POLL_MS;
      timeoutId = window.setTimeout(async () => {
        if (pollAbort) return;
        await runHeartbeatProbe();
        scheduleRecursive();
      }, delay) as unknown as number;
    };

    void runHeartbeatProbe().finally(scheduleRecursive);

    const onFocus = () => void runHeartbeatProbe();
    window.addEventListener("focus", onFocus);

    return () => {
      pollAbort = true;
      if (timeoutId != null) window.clearTimeout(timeoutId);
      if (debounceRef.current != null) window.clearTimeout(debounceRef.current);
      window.removeEventListener("focus", onFocus);
    };
  }, [runHeartbeatProbe, userId]);

  const adv = propagationAdvisory;
  const st = adv?.consistency_status;
  if (!adv || (st !== "lagging" && st !== "stuck")) {
    return null;
  }

  const isStuck = st === "stuck";

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        isStuck
          ? "pointer-events-none fixed bottom-0 left-0 right-0 z-[60] border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs text-red-950 shadow-sm dark:border-red-900 dark:bg-red-950/40 dark:text-red-100"
          : "pointer-events-none fixed bottom-0 left-0 right-0 z-[60] border-t border-amber-200 bg-amber-50 px-4 py-2 text-center text-xs text-amber-950 shadow-sm dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
      }
    >
      {isStuck
        ? "RBAC event delivery appears delayed. Operations remain server-authoritative; contact support if this persists."
        : "Permission updates may still be reaching this browser session. Authorization always follows the server."}
      {typeof adv.derived_propagation_lag_ms === "number" && adv.derived_propagation_lag_ms > 0
        ? ` (≈ ${Math.round(adv.derived_propagation_lag_ms / 1000)}s)`
        : ""}
    </div>
  );
}
