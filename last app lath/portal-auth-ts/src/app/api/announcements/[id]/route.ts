import { NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "manage_settings", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const { id } = await params;
  const admin = createSupabaseAdminClient();
  const { data: old } = await admin.from("announcements").select("*").eq("id", id).single();
  const { error } = await admin.from("announcements").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  await writeAuditEvent(
    {
      actorId: userId,
      action: "announcement.delete",
      entityType: "announcement",
      entityId: id,
      oldData: (old ?? null) as Record<string, unknown> | null,
    },
    request,
  );
  return NextResponse.json({ ok: true });
}

