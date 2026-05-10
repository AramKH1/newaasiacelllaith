import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

type PatchBody = {
  name?: string;
  slug?: string;
  description?: string | null;
  manager_profile_id?: string | null;
};

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminContext(request);
    const { id } = await params;
    const body = (await request.json()) as PatchBody;
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = body.name;
    if (body.slug !== undefined) patch.slug = String(body.slug).trim().toLowerCase().replace(/\s+/g, "-");
    if (body.description !== undefined) patch.description = body.description;
    if (body.manager_profile_id !== undefined) patch.manager_profile_id = body.manager_profile_id;
    if (Object.keys(patch).length === 0) {
      return NextResponse.json({ error: "No fields" }, { status: 400 });
    }
    patch.updated_at = new Date().toISOString();
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient.from("teams").update(patch).eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: ctx.requesterId,
        action: "team.update",
        entityType: "team",
        entityId: id,
        newData: patch,
      },
      request,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminContext(request);
    if (ctx.requesterRole !== "super_admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { id } = await params;
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient.from("teams").delete().eq("id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: ctx.requesterId,
        action: "team.delete",
        entityType: "team",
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
