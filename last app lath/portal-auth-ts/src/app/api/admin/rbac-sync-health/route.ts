import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/auth/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Aggregated RBAC propagation health (outbox + projection). Admin-only; not used for authorization.
 */
export async function GET(request: Request) {
  try {
    await requireAdminContext(request);
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("service_rbac_projection_health_snap");
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
