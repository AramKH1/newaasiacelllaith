import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { writeAuditEvent } from "@/lib/audit/logger";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminContext(request);
    const { id: teamId } = await params;
    const adminClient = createSupabaseAdminClient();
    const { data, error } = await adminClient
      .from("team_members")
      .select("team_id,profile_id,is_lead,joined_at")
      .eq("team_id", teamId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ members: data ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requireAdminContext(request);
    const { id: teamId } = await params;
    const body = (await request.json()) as { profile_id?: string; is_lead?: boolean };
    const profileId = String(body.profile_id || "").trim();
    if (!profileId) {
      return NextResponse.json({ error: "profile_id required" }, { status: 400 });
    }
    const adminClient = createSupabaseAdminClient();
    const { error } = await adminClient.from("team_members").upsert(
      {
        team_id: teamId,
        profile_id: profileId,
        is_lead: Boolean(body.is_lead),
      },
      { onConflict: "team_id,profile_id" },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: ctx.requesterId,
        action: "team.member_add",
        entityType: "team_members",
        entityId: teamId,
        newData: { profile_id: profileId },
      },
      request,
    );
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
