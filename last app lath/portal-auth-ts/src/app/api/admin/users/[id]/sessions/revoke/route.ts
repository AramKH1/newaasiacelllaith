import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

/**
 * Invalidate all refresh tokens for the user (forces re-auth on next refresh).
 * Uses a micro ban then lift — compatible with GoTrue session invalidation.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminContext(request);
    if (ctx.requesterRole !== "super_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const adminClient = createSupabaseAdminClient();
    const kick = await adminClient.auth.admin.updateUserById(id, { ban_duration: "2s" });
    if (kick.error) return NextResponse.json({ error: kick.error.message }, { status: 400 });
    const unban = await adminClient.auth.admin.updateUserById(id, { ban_duration: "none" });
    if (unban.error) return NextResponse.json({ error: unban.error.message }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: ctx.requesterId,
        action: "user.sessions_revoke",
        entityType: "profile",
        entityId: id,
      },
      request,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
