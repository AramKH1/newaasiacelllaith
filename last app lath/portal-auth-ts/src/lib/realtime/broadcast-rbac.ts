import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type RbacBroadcastType = "role_updated" | "permission_updated" | "user_updated" | "feedback_updated";

/** User-scoped channel: clients subscribe as `rbac:user:${userId}`. */
export function rbacUserChannelName(userId: string) {
  return `rbac:user:${userId}`;
}

/** All admin/staff dashboards subscribe to invalidate shared rosters. */
export const RBAC_STAFF_CHANNEL = "rbac:staff";

async function subscribeAndSend(channelName: string, event: string, payload: Record<string, unknown>): Promise<void> {
  const supabase = createSupabaseAdminClient();
  const channel = supabase.channel(channelName);

  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("Realtime subscribe timeout")), 8_000);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        clearTimeout(t);
        resolve();
      }
      if (status === "CHANNEL_ERROR") {
        clearTimeout(t);
        reject(new Error("Realtime CHANNEL_ERROR"));
      }
    });
  });

  await channel.send({ type: "broadcast", event, payload });
  await supabase.removeChannel(channel);
}

/** Notify one user session (multiple tabs/devices each subscribe to this channel name). */
export async function broadcastRbacToUser(userId: string, payload: { permission_version: number; type: RbacBroadcastType }) {
  try {
    await subscribeAndSend(rbacUserChannelName(userId), "permission_updated", {
      ...payload,
      user_id: userId,
      ts: new Date().toISOString(),
    });
  } catch {
    /** Non-fatal: DB triggers still bumped permission_version — clients refetch on next navigation. */
  }
}

/** Notify all open admin dashboards to refetch roster. */
export async function broadcastStaffRosterStale(payload: { affected_user_id?: string }) {
  try {
    await subscribeAndSend(RBAC_STAFF_CHANNEL, "admin_refresh", {
      ...payload,
      ts: new Date().toISOString(),
    });
  } catch {
    /** ignore */
  }
}
