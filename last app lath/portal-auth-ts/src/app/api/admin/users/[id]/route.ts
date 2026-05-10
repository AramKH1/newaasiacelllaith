import { NextResponse } from "next/server";
import { requireAdminContext, canAssignRoleBy } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { auditRequestHints } from "@/lib/audit/logger";
import { AppRole } from "@/types/auth";

type UpdateUserBody = {
  role?: AppRole;
  is_active?: boolean;
  shop_id?: string | null;
  team_scope?: string | null;
  full_name?: string | null;
  phone?: string | null;
  username?: string | null;
  manager_profile_id?: string | null;
};

type ServiceProfilesPatchResult = {
  permission_version?: number;
  role_changed?: boolean;
  role?: string;
};

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminContext(request);
    const { id } = await params;
    const body = (await request.json()) as UpdateUserBody;
    const adminClient = createSupabaseAdminClient();

    const { data: currentProfile, error: currentErr } = await adminClient
      .from("profiles")
      .select("id,role,is_active")
      .eq("id", id)
      .single();
    if (currentErr || !currentProfile) {
      return NextResponse.json({ error: "User profile not found." }, { status: 404 });
    }

    const oldRole = currentProfile.role as AppRole;
    const nextRole = (body.role ?? oldRole) as AppRole;

    if (!canAssignRoleBy(ctx.requesterRole, nextRole)) {
      return NextResponse.json({ error: "Cannot assign this role." }, { status: 403 });
    }

    if (ctx.requesterRole === "admin" && oldRole === "super_admin") {
      return NextResponse.json({ error: "Cannot manage super admin user." }, { status: 403 });
    }

    const patch: Record<string, unknown> = {};
    if (body.role !== undefined) {
      patch.role = body.role;
      if (body.role !== oldRole) patch.role_change_reason = "changed from users admin panel";
    }
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
    if (body.shop_id !== undefined) patch.shop_id = body.shop_id;
    if (body.team_scope !== undefined) patch.team_scope = body.team_scope;
    if (body.full_name !== undefined) patch.full_name = body.full_name;
    if (body.phone !== undefined) patch.phone = body.phone;
    if (body.username !== undefined) patch.username = body.username;
    if (body.manager_profile_id !== undefined) patch.manager_profile_id = body.manager_profile_id;

    const hints = auditRequestHints(request);

    const { data: rpcRaw, error: rpcErr } = await adminClient.rpc(
      "service_profiles_apply_patch",
      {
        p_profile_id: id,
        p_actor_id: ctx.requesterId,
        p_patch: patch,
        p_client_context: {
          ip: hints.ip,
          user_agent: hints.userAgent,
        },
      } as never,
    );
    if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 400 });

    const rpcData = rpcRaw as ServiceProfilesPatchResult | null;
    const pv = Number(rpcData?.permission_version ?? 0);

    return NextResponse.json({ ok: true, permission_version: pv });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
