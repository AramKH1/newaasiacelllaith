import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

function isActiveNow(startsAt: string | null, endsAt: string | null, isActive: boolean) {
  if (!isActive) return false;
  const now = Date.now();
  const s = startsAt ? new Date(startsAt).getTime() : null;
  const e = endsAt ? new Date(endsAt).getTime() : null;
  if (s && now < s) return false;
  if (e && now > e) return false;
  return true;
}

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_dashboard", [
    "agent",
    "editor",
    "admin",
    "super_admin",
    "shop_manager",
  ]);
  if (!auth.ok) return auth.response;
  const { profile } = auth;
  const admin = createSupabaseAdminClient();
  const role = request.nextUrl.searchParams.get("role") || profile.role;
  const limit = Math.min(100, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || "20")));
  const allScope = request.nextUrl.searchParams.get("all") === "1";

  if (allScope) {
    const manageAuth = await requirePermissionForApi(request, "manage_settings", ["admin", "super_admin"]);
    if (!manageAuth.ok) return manageAuth.response;
  }

  const { data, error } = await admin
    .from("announcements")
    .select("id,title,body,level,is_active,starts_at,ends_at,target_roles,display_on,updated_at,created_by")
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  const rows = (data ?? []).filter((a: any) => {
    const targets: string[] = a.target_roles || [];
    const roleAllowed = !targets.length || targets.includes(role);
    if (allScope) return roleAllowed;
    return roleAllowed && isActiveNow(a.starts_at, a.ends_at, a.is_active);
  });
  return NextResponse.json({ announcements: rows });
}

type UpsertBody = {
  id?: string;
  title: string;
  body: string;
  level?: "info" | "campaign" | "critical";
  is_active?: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  target_roles?: string[];
  display_on?: "ticker" | "announcements" | "both";
};

export async function POST(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "manage_settings", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const { userId } = auth;
  const admin = createSupabaseAdminClient();
  const body = (await request.json()) as UpsertBody;

  const payload = {
    title: body.title,
    body: body.body,
    level: body.level ?? "info",
    is_active: body.is_active ?? true,
    starts_at: body.starts_at ?? null,
    ends_at: body.ends_at ?? null,
    target_roles: body.target_roles ?? [],
    display_on: body.display_on ?? "both",
    updated_by: userId,
    created_by: userId,
  };

  if (!body.id) {
    const { data, error } = await admin.from("announcements").insert(payload).select("*").single();
    if (error || !data) return NextResponse.json({ error: error?.message || "Create failed" }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: userId,
        action: "announcement.create",
        entityType: "announcement",
        entityId: data.id,
        newData: data as unknown as Record<string, unknown>,
      },
      request,
    );
    return NextResponse.json({ announcement: data }, { status: 201 });
  }

  const { data: old } = await admin.from("announcements").select("*").eq("id", body.id).single();
  const { data, error } = await admin.from("announcements").update(payload).eq("id", body.id).select("*").single();
  if (error || !data) return NextResponse.json({ error: error?.message || "Update failed" }, { status: 400 });
  await writeAuditEvent(
    {
      actorId: userId,
      action: "announcement.update",
      entityType: "announcement",
      entityId: data.id,
      oldData: (old ?? null) as Record<string, unknown> | null,
      newData: data as unknown as Record<string, unknown>,
    },
    request,
  );
  return NextResponse.json({ announcement: data });
}

