import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_audit_logs", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;
  const admin = createSupabaseAdminClient();

  const q = request.nextUrl.searchParams.get("q")?.trim() || "";
  const entityType = request.nextUrl.searchParams.get("entity_type")?.trim() || "";
  const action = request.nextUrl.searchParams.get("action")?.trim() || "";
  const actorId = request.nextUrl.searchParams.get("actor_id")?.trim() || "";
  const from = request.nextUrl.searchParams.get("from")?.trim() || "";
  const to = request.nextUrl.searchParams.get("to")?.trim() || "";
  const limit = Math.min(200, Math.max(1, Number(request.nextUrl.searchParams.get("limit") || "50")));

  let qb = admin
    .from("audit_logs")
    .select("id,actor_id,action,entity_type,entity_id,old_data,new_data,metadata,ip,user_agent,created_at")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (entityType) qb = qb.eq("entity_type", entityType);
  if (action) qb = qb.eq("action", action);
  if (actorId) qb = qb.eq("actor_id", actorId);
  if (from) qb = qb.gte("created_at", from);
  if (to) qb = qb.lte("created_at", to);
  if (q) qb = qb.or(`action.ilike.%${q}%,entity_type.ilike.%${q}%,entity_id.ilike.%${q}%`);

  const { data, error } = await qb;
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ logs: data ?? [] });
}

