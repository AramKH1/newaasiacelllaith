import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { requireAuthForApi } from "@/lib/auth/require-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function parseId(raw: string): string | null {
  const trimmed = String(raw).trim();
  return /^\d+$/.test(trimmed) ? trimmed : null;
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authByPerm = await requirePermissionForApi(request, "view_agent_feedback");
  if (!authByPerm.ok) {
    const authByRole = await requireAuthForApi(request, ["editor", "admin", "super_admin"]);
    if (!authByRole.ok) return authByRole.response;
  }

  const { id: idParam } = await params;
  const id = parseId(idParam);
  if (id == null) {
    return NextResponse.json({ error: "Invalid feedback id" }, { status: 400 });
  }

  let body: { comment?: string; status?: string };
  try {
    body = (await request.json()) as { comment?: string; status?: string };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (typeof body.comment === "string") {
    patch.comment = body.comment.slice(0, 1500);
  }
  if (typeof body.status === "string") {
    patch.status = body.status.slice(0, 40);
  }
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
  }

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: "Server misconfigured", hint: msg.includes("SERVICE_ROLE") ? "Set SUPABASE_SERVICE_ROLE_KEY on the host." : msg },
      { status: 503 },
    );
  }

  const { error } = await admin.from("article_feedback").update(patch).eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authByPerm = await requirePermissionForApi(request, "view_agent_feedback");
  if (!authByPerm.ok) {
    const authByRole = await requireAuthForApi(request, ["editor", "admin", "super_admin"]);
    if (!authByRole.ok) return authByRole.response;
  }

  const { id: idParam } = await params;
  const id = parseId(idParam);
  if (id == null) {
    return NextResponse.json({ error: "Invalid feedback id" }, { status: 400 });
  }

  let admin;
  try {
    admin = createSupabaseAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json(
      { error: "Server misconfigured", hint: msg.includes("SERVICE_ROLE") ? "Set SUPABASE_SERVICE_ROLE_KEY on the host." : msg },
      { status: 503 },
    );
  }

  const { error } = await admin.from("article_feedback").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
