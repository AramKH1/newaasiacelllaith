import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_dashboard", [
    "agent",
    "editor",
    "admin",
    "super_admin",
    "shop_manager",
  ]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const onlyUnread = request.nextUrl.searchParams.get("unread") === "1";
  const admin = createSupabaseAdminClient();
  let qb = admin
    .from("notifications")
    .select("id,type,title,body,is_read,read_at,created_at,metadata")
    .eq("profile_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (onlyUnread) qb = qb.eq("is_read", false);
  const { data, error } = await qb;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ notifications: data ?? [] });
}

type BroadcastBody = {
  profile_ids?: string[];
  role?: string;
  title: string;
  body: string;
  type?: "system" | "announcement" | "report" | "article" | "shop" | "security";
  metadata?: Record<string, unknown>;
};

export async function POST(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "manage_users", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const admin = createSupabaseAdminClient();
  const body = (await request.json()) as BroadcastBody;

  let targetIds = body.profile_ids ?? [];
  if (!targetIds.length && body.role) {
    const { data } = await admin.from("profiles").select("id").eq("role", body.role);
    targetIds = (data ?? []).map((x: any) => x.id);
  }
  if (!targetIds.length) return NextResponse.json({ error: "No targets specified." }, { status: 400 });

  const rows = targetIds.map((profileId) => ({
    profile_id: profileId,
    type: body.type ?? "system",
    title: body.title,
    body: body.body,
    metadata: body.metadata ?? {},
    created_by: userId,
  }));
  const { error } = await admin.from("notifications").insert(rows);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  await writeAuditEvent(
    {
      actorId: userId,
      action: "notification.broadcast",
      entityType: "notification",
      metadata: { target_count: rows.length, role: body.role ?? null },
    },
    request,
  );
  return NextResponse.json({ ok: true, count: rows.length });
}

