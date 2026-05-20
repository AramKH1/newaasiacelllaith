import { NextResponse } from "next/server";
import { requireAdminContext, canAssignRoleBy } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { auditRequestHints, writeAuditEvent } from "@/lib/audit/logger";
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
  department?: string | null;
  job_title?: string | null;
  account_notes?: string | null;
  tags?: string[] | null;
  join_date?: string | null;
  employee_id?: string | null;
  avatar_url?: string | null;
  team_type?: string | null;
  primary_team_id?: string | null;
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
      } as never,
    );
    if (rpcErr) return NextResponse.json({ error: rpcErr.message }, { status: 400 });

    const rpcData = rpcRaw as ServiceProfilesPatchResult | null;
    const pv = Number(rpcData?.permission_version ?? 0);

    const hr: Record<string, unknown> = {};
    if (body.department !== undefined) hr.department = body.department;
    if (body.job_title !== undefined) hr.job_title = body.job_title;
    if (body.account_notes !== undefined) hr.account_notes = body.account_notes;
    if (body.tags !== undefined) hr.tags = body.tags;
    if (body.join_date !== undefined) hr.join_date = body.join_date;
    if (body.employee_id !== undefined) hr.employee_id = body.employee_id;
    if (body.avatar_url !== undefined) hr.avatar_url = body.avatar_url;
    if (body.team_type !== undefined) hr.team_type = body.team_type;
    if (body.primary_team_id !== undefined) hr.primary_team_id = body.primary_team_id;
    if (Object.keys(hr).length > 0) {
      hr.updated_by = ctx.requesterId;
      const { error: hrErr } = await adminClient.from("profiles").update(hr).eq("id", id);
      if (hrErr) return NextResponse.json({ error: hrErr.message }, { status: 400 });
      try {
        await writeAuditEvent(
          {
            actorId: ctx.requesterId,
            action: "user.update_hr",
            entityType: "profile",
            entityId: id,
            newData: hr,
          },
          request,
        );
      } catch (_) { /* audit failure should not block update */ }
    }

    return NextResponse.json({ ok: true, permission_version: pv });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

/** Hard-delete auth user + profile cascade — Super Admin only. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminContext(request);
    if (ctx.requesterRole !== "super_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    if (ctx.requesterId === id) {
      return NextResponse.json({ error: "Cannot delete your own account." }, { status: 400 });
    }
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient.auth.admin.deleteUser(id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    try {
      await writeAuditEvent(
        {
          actorId: ctx.requesterId,
          action: "user.delete",
          entityType: "profile",
          entityId: id,
        },
        request,
      );
    } catch (_) { /* audit failure should not block delete */ }
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
