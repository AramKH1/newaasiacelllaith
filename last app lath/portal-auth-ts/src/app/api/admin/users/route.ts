import { NextResponse } from "next/server";
import { requireAdminContext, canAssignRoleBy } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { AppRole } from "@/types/auth";
import { writeAuditEvent } from "@/lib/audit/logger";
import { getSiteUrl } from "@/lib/site-url";

type CreateUserBody = {
  email: string;
  password: string;
  full_name: string;
  role: AppRole;
  shop_id?: string | null;
  team_scope?: string | null;
  phone?: string | null;
  username?: string | null;
  manager_profile_id?: string | null;
};

type InviteUserBody = {
  email: string;
  role: AppRole;
  full_name?: string;
  shop_id?: string | null;
  team_scope?: string | null;
  phone?: string | null;
  username?: string | null;
  manager_profile_id?: string | null;
};

export async function GET(request: Request) {
  try {
    await requireAdminContext(request);
    const adminClient = createSupabaseAdminClient();
    const { data, error } = await adminClient
      .from("profiles")
      .select(
        "id,email,full_name,role,shop_id,is_active,team_scope,phone,username,manager_profile_id,department,job_title,account_notes,tags,join_date,employee_id,avatar_url,team_type,primary_team_id,updated_at",
      )
      .order("updated_at", { ascending: false })
      .limit(300);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ users: data ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminContext(request);
    const body = (await request.json()) as CreateUserBody | InviteUserBody;
    const adminClient = createSupabaseAdminClient();

    if ("password" in body) {
      if (!canAssignRoleBy(ctx.requesterRole, body.role)) {
        return NextResponse.json({ error: "Cannot assign this role." }, { status: 403 });
      }

      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
        user_metadata: { full_name: body.full_name ?? null },
      });
      if (createError || !created.user) {
        return NextResponse.json({ error: createError?.message || "User creation failed" }, { status: 400 });
      }

      const { error: profileError } = await adminClient.from("profiles").upsert({
        id: created.user.id,
        email: body.email,
        full_name: body.full_name,
        role: body.role,
        shop_id: body.shop_id ?? null,
        team_scope: body.team_scope ?? null,
        phone: body.phone ?? null,
        username: body.username ?? null,
        manager_profile_id: body.manager_profile_id ?? null,
        is_active: true,
      });
      if (profileError) return NextResponse.json({ error: profileError.message }, { status: 400 });

      const { error: historyError } = await adminClient.from("profile_role_history").insert({
        profile_id: created.user.id,
        old_role: null,
        new_role: body.role,
        reason: "initial assignment on create",
        changed_by: ctx.requesterId,
      });
      if (historyError) {
        return NextResponse.json({ error: historyError.message }, { status: 400 });
      }

      try {
        await writeAuditEvent(
          {
            actorId: ctx.requesterId,
            action: "user.create",
            entityType: "profile",
            entityId: created.user.id,
            newData: {
              email: body.email,
              role: body.role,
              shop_id: body.shop_id ?? null,
              team_scope: body.team_scope ?? null,
            },
          },
          request,
        );
      } catch (_) { /* audit failure should not block user creation */ }

      return NextResponse.json({ ok: true, userId: created.user.id }, { status: 201 });
    }

    if (!canAssignRoleBy(ctx.requesterRole, body.role)) {
      return NextResponse.json({ error: "Cannot assign this role." }, { status: 403 });
    }

    const inviteRedirectTo = `${getSiteUrl()}/kb.html`;
    const { data: inviteData, error: inviteError } = await adminClient.auth.admin.inviteUserByEmail(body.email, {
      redirectTo: inviteRedirectTo,
      data: { full_name: body.full_name ?? null },
    });
    if (inviteError || !inviteData.user) {
      return NextResponse.json({ error: inviteError?.message || "Invite failed" }, { status: 400 });
    }

    const { error: profileError } = await adminClient.from("profiles").upsert({
      id: inviteData.user.id,
      email: body.email,
      full_name: body.full_name ?? null,
      role: body.role,
      shop_id: body.shop_id ?? null,
      team_scope: body.team_scope ?? null,
      phone: "phone" in body ? body.phone ?? null : null,
      username: "username" in body ? body.username ?? null : null,
      manager_profile_id: "manager_profile_id" in body ? body.manager_profile_id ?? null : null,
      is_active: true,
    });
    if (profileError) return NextResponse.json({ error: profileError.message }, { status: 400 });

    const { error: historyError } = await adminClient.from("profile_role_history").insert({
      profile_id: inviteData.user.id,
      old_role: null,
      new_role: body.role,
      reason: "initial assignment on invite",
      changed_by: ctx.requesterId,
    });
    if (historyError) {
      return NextResponse.json({ error: historyError.message }, { status: 400 });
    }

    try {
      await writeAuditEvent(
        {
          actorId: ctx.requesterId,
          action: "user.invite",
          entityType: "profile",
          entityId: inviteData.user.id,
          newData: {
            email: body.email,
            role: body.role,
            shop_id: body.shop_id ?? null,
            team_scope: body.team_scope ?? null,
          },
        },
        request,
      );
    } catch (_) { /* audit failure should not block invite */ }

    return NextResponse.json({ ok: true, userId: inviteData.user.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
