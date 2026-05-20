import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

export async function GET(request: Request) {
  try {
    await requireAdminContext(request);
    const adminClient = createSupabaseAdminClient();
    const { data, error } = await adminClient
      .from("teams")
      .select("id,name,slug,description,manager_profile_id,created_at,updated_at,metadata")
      .order("name", { ascending: true })
      .limit(500);
    if (error) return NextResponse.json({ error: error.message, hint: "Run supabase-enterprise-platform-v1.sql" }, { status: 400 });
    return NextResponse.json({ teams: data ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireAdminContext(request);
    const body = (await request.json()) as {
      name?: string;
      slug?: string;
      description?: string | null;
      manager_profile_id?: string | null;
    };
    const name = String(body.name || "").trim();
    const slug = String(body.slug || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-");
    if (!name || !slug) {
      return NextResponse.json({ error: "name and slug required" }, { status: 400 });
    }
    const adminClient = createSupabaseAdminClient();
    const { data, error } = await adminClient
      .from("teams")
      .insert({
        name,
        slug,
        description: body.description ?? null,
        manager_profile_id: body.manager_profile_id ?? null,
      })
      .select("id")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    try {
      await writeAuditEvent(
        {
          actorId: ctx.requesterId,
          action: "team.create",
          entityType: "team",
          entityId: data?.id ?? null,
          newData: { name, slug },
        },
        request,
      );
    } catch (_) { /* audit failure should not block team creation */ }
    return NextResponse.json({ ok: true, id: data?.id }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
