import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveShopManagerContext, canManageShop } from "@/lib/shop/authorization";
import { ShopStatus } from "@/types/shop";
import { writeAuditEvent } from "@/lib/audit/logger";

const allowedStatus: ShopStatus[] = ["online", "issue", "maintenance", "degraded", "offline"];

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePermissionForApi(request, "view_shops", ["shop_manager", "admin", "super_admin"]);
    if (!gate.ok) return gate.response;

    const ctx = await resolveShopManagerContext();
    const admin = createSupabaseAdminClient();

    let shopQuery = admin
      .from("shops")
      .select("id,code,name,city,district,address,phone,current_status,services,opening_hours,notes,updated_at");
    if (ctx.role === "shop_manager") shopQuery = shopQuery.eq("id", ctx.managedShopId);
    const { data: shop, error } = await shopQuery.limit(1).single();
    if (error || !shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

    const { data: logs } = await admin
      .from("shop_status_logs")
      .select("id,shop_id,old_status,new_status,reason,created_at,changed_by")
      .eq("shop_id", shop.id)
      .order("created_at", { ascending: false })
      .limit(50);

    return NextResponse.json({ shop, logs: logs ?? [] });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

type UpdateShopBody = {
  services?: string[];
  opening_hours?: Record<string, unknown>;
  notes?: string | null;
  phone?: string | null;
};

export async function PATCH(request: NextRequest) {
  try {
    const gate = await requirePermissionForApi(request, "update_shop_status", [
      "shop_manager",
      "admin",
      "super_admin",
    ]);
    if (!gate.ok) return gate.response;

    const ctx = await resolveShopManagerContext();
    const admin = createSupabaseAdminClient();
    const body = (await request.json()) as UpdateShopBody;

    const adminShopId = request.nextUrl.searchParams.get("shop_id");
    const { data: profile } = await admin.from("profiles").select("shop_id").eq("id", ctx.userId).single();
    const targetShopId = String(adminShopId || profile?.shop_id || ctx.managedShopId || "");
    if (!targetShopId) return NextResponse.json({ error: "No shop linked to user." }, { status: 400 });
    if (!canManageShop(ctx.role, ctx.managedShopId, targetShopId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const patch: Record<string, unknown> = { updated_by: ctx.userId };
    if (body.services !== undefined) patch.services = body.services.filter(Boolean);
    if (body.opening_hours !== undefined) patch.opening_hours = body.opening_hours;
    if (body.notes !== undefined) patch.notes = body.notes;
    if (body.phone !== undefined) patch.phone = body.phone;

    const { data: updated, error } = await admin
      .from("shops")
      .update(patch)
      .eq("id", targetShopId)
      .select("id,code,name,city,district,address,phone,current_status,services,opening_hours,notes,updated_at")
      .single();

    if (error || !updated) return NextResponse.json({ error: error?.message || "Failed to update shop." }, { status: 400 });
    await writeAuditEvent(
      {
        actorId: ctx.userId,
        action: "shop.update_operational_fields",
        entityType: "shop",
        entityId: targetShopId,
        newData: patch,
      },
      request,
    );
    return NextResponse.json({ shop: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}

type UpdateStatusBody = {
  status: ShopStatus;
  reason?: string;
};

export async function POST(request: NextRequest) {
  try {
    const ctx = await resolveShopManagerContext();
    const admin = createSupabaseAdminClient();
    const body = (await request.json()) as UpdateStatusBody;
    if (!allowedStatus.includes(body.status)) {
      return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
    }

    const adminShopId = request.nextUrl.searchParams.get("shop_id");
    const { data: profile } = await admin.from("profiles").select("shop_id").eq("id", ctx.userId).single();
    const targetShopId = String(adminShopId || profile?.shop_id || ctx.managedShopId || "");
    if (!targetShopId) return NextResponse.json({ error: "No shop linked to user." }, { status: 400 });
    if (!canManageShop(ctx.role, ctx.managedShopId, targetShopId)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: current, error: findErr } = await admin
      .from("shops")
      .select("id,current_status")
      .eq("id", targetShopId)
      .single();
    if (findErr || !current) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

    const oldStatus = current.current_status as ShopStatus | null;
    const { data: updated, error } = await admin
      .from("shops")
      .update({ current_status: body.status, updated_by: ctx.userId })
      .eq("id", targetShopId)
      .select("id,code,name,city,district,address,phone,current_status,services,opening_hours,notes,updated_at")
      .single();
    if (error || !updated) return NextResponse.json({ error: error?.message || "Status update failed." }, { status: 400 });

    const { error: logErr } = await admin.from("shop_status_logs").insert({
      shop_id: targetShopId,
      old_status: oldStatus,
      new_status: body.status,
      reason: body.reason || null,
      changed_by: ctx.userId,
    });
    if (logErr) return NextResponse.json({ error: logErr.message }, { status: 400 });

    await writeAuditEvent(
      {
        actorId: ctx.userId,
        action: "shop.status_change",
        entityType: "shop",
        entityId: targetShopId,
        oldData: { current_status: oldStatus },
        newData: { current_status: body.status, reason: body.reason || null },
      },
      request,
    );

    return NextResponse.json({ shop: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
