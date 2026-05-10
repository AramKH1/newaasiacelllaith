import { NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermissionForApi(request, "view_dashboard", [
    "agent",
    "editor",
    "admin",
    "super_admin",
    "shop_manager",
  ]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const { id } = await params;
  const admin = createSupabaseAdminClient();

  const { data: row } = await admin.from("notifications").select("id,profile_id,is_read").eq("id", id).single();
  if (!row) return NextResponse.json({ error: "Notification not found" }, { status: 404 });
  if (row.profile_id !== userId) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { error } = await admin
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("profile_id", userId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

