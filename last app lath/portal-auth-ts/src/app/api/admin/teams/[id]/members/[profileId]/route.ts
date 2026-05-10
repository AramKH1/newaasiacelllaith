import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string; profileId: string }> },
) {
  try {
    const ctx = await requireAdminContext(request);
    const { id: teamId, profileId } = await params;
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient.from("team_members").delete().eq("team_id", teamId).eq("profile_id", profileId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: ctx.requesterId,
        action: "team.member_remove",
        entityType: "team_members",
        entityId: teamId,
        metadata: { profile_id: profileId },
      },
      request,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
