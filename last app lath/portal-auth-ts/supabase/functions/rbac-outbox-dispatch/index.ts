import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

/** Matches `src/lib/realtime/broadcast-rbac.ts` channel naming. */
const RBAC_STAFF_CHANNEL = "rbac:staff";

function rbacUserChannelName(userId: string) {
  return `rbac:user:${userId}`;
}

type OutboxRow = {
  id: string;
  event_type: string;
  payload: Record<string, unknown>;
};

async function subscribeAndSend(
  supabase: SupabaseClient,
  channelName: string,
  event: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const channel = supabase.channel(channelName);
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Realtime subscribe timeout")), 12_000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(t);
        resolve();
      }
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(t);
        reject(new Error(`Realtime ${status}`));
      }
    });
  });
  const { error } = await channel.send({ type: "broadcast", event, payload });
  await supabase.removeChannel(channel);
  if (error) throw new Error(error.message);
}

async function dispatchRealtimeUserRbac(supabase: SupabaseClient, row: OutboxRow) {
  const userId = String(row.payload.user_id ?? "");
  if (!userId) throw new Error("realtime_user_rbac missing user_id");
  const permissionVersion = Number(row.payload.permission_version ?? 0);
  const broadcastType = String(row.payload.broadcast_type ?? "permission_updated");
  await subscribeAndSend(supabase, rbacUserChannelName(userId), "permission_updated", {
    permission_version: permissionVersion,
    type: broadcastType,
    user_id: userId,
    ts: new Date().toISOString(),
  });
  const processedAt = new Date().toISOString();
  const { error: ackErr } = await supabase.rpc("service_rbac_projection_ack", {
    p_user_id: userId,
    p_event_permission_version: permissionVersion,
    p_processed_at: processedAt,
  });
  if (ackErr) console.error("[rbac-outbox-dispatch] projection_ack failed", userId, ackErr);
}

async function dispatchRealtimeStaffRoster(supabase: SupabaseClient, row: OutboxRow) {
  const p = row.payload ?? {};
  await subscribeAndSend(supabase, RBAC_STAFF_CHANNEL, "admin_refresh", {
    ...p,
    ts: new Date().toISOString(),
  });
}

async function dispatchAuthBanSync(supabase: SupabaseClient, row: OutboxRow) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const userId = String(row.payload.user_id ?? "");
  if (!userId) throw new Error("auth_ban_sync missing user_id");
  const ban = Boolean(row.payload.ban);

  const res = await fetch(`${url}/auth/v1/admin/users/${userId}`, {
    method: "PATCH",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ban_duration: ban ? "876000h" : "none",
    }),
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Auth admin PATCH ${res.status}: ${txt.slice(0, 500)}`);
  }

  const processedAt = new Date().toISOString();
  const { error: touchErr } = await supabase.rpc("service_rbac_projection_touch_processed", {
    p_user_id: userId,
    p_processed_at: processedAt,
  });
  if (touchErr) console.error("[rbac-outbox-dispatch] projection_touch failed", userId, touchErr);
}

async function dispatchOne(supabase: SupabaseClient, row: OutboxRow): Promise<void> {
  switch (row.event_type) {
    case "realtime_user_rbac":
      return dispatchRealtimeUserRbac(supabase, row);
    case "realtime_staff_roster":
      return dispatchRealtimeStaffRoster(supabase, row);
    case "auth_ban_sync":
      return dispatchAuthBanSync(supabase, row);
    default:
      throw new Error(`Unknown rbac_outbox event_type: ${row.event_type}`);
  }
}

function getSupabaseAdmin(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Missing Supabase env");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

Deno.serve(async () => {
  try {
    const supabase = getSupabaseAdmin();
    let total = 0;

    while (true) {
      const { data: rows, error } = await supabase.rpc("service_claim_rbac_outbox", { p_limit: 40 });
      if (error) {
        console.error("[rbac-outbox-dispatch] claim failed", error);
        return new Response(JSON.stringify({ ok: false, error }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }
      const batch = (rows ?? []) as OutboxRow[];
      if (batch.length === 0) break;
      total += batch.length;

      for (const row of batch) {
        try {
          await dispatchOne(supabase, row);
          await supabase.rpc("service_finish_rbac_outbox", {
            p_id: row.id,
            p_success: true,
            p_error: null,
          });
        } catch (err) {
          console.error("[rbac-outbox-dispatch] dispatch failed", row.id, row.event_type, err);
          await supabase.rpc("service_finish_rbac_outbox", {
            p_id: row.id,
            p_success: false,
            p_error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    return new Response(JSON.stringify({ ok: true, claimed: total }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("[rbac-outbox-dispatch] fatal", e);
    return new Response(JSON.stringify({ ok: false, error: String(e) }), { status: 500 });
  }
});
