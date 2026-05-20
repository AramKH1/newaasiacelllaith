import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveShopManagerContext, canManageShop } from "@/lib/shop/authorization";
import { SHOP_ROW_SELECT, normalizeShopLogRow, normalizeShopRow } from "@/lib/shop/normalize";
import { ShopStatus } from "@/types/shop";
import { writeAuditEvent } from "@/lib/audit/logger";

const allowedStatus: ShopStatus[] = ["online", "issue", "maintenance", "degraded", "offline"];

function resolveTargetShopId(
  request: NextRequest,
  ctx: { userId: string; role: string; managedShopId: string },
  profileShopId: string | number | null | undefined,
) {
  const param = request.nextUrl.searchParams.get("shop_id");
  if (param) return param;
  if (ctx.role === "shop_manager") return ctx.managedShopId;
  if (profileShopId != null && profileShopId !== "") return String(profileShopId);
  return "";
}

export async function GET(request: NextRequest) {
  try {
    const gate = await requirePermissionForApi(request, "view_shops", ["shop_manager", "admin", "super_admin"]);
    if (!gate.ok) return gate.response;

    const ctx = await resolveShopManagerContext();
    const admin = createSupabaseAdminClient();
    const isAdmin = ctx.role === "admin" || ctx.role === "super_admin";

    const { data: allRows, error: listErr } = await admin
      .from("shops")
      .select(SHOP_ROW_SELECT)
      .order("name", { ascending: true, nullsFirst: false })
      .order("shop_name", { ascending: true });

    if (listErr) return NextResponse.json({ error: listErr.message }, { status: 400 });
    const shops = (allRows ?? []).map((row) => normalizeShopRow(row as Record<string, unknown>));
    if (!shops.length) return NextResponse.json({ error: "No shops in database." }, { status: 404 });

    let targetId = resolveTargetShopId(request, ctx, null);
    if (!targetId) {
      if (ctx.role === "shop_manager") {
        targetId = ctx.managedShopId;
      } else {
        targetId = shops[0].id;
      }
    }

    const shop = shops.find((s) => s.id === targetId);
    if (!shop) return NextResponse.json({ error: "Shop not found" }, { status: 404 });

    const { data: logRows } = await admin
      .from("shop_status_logs")
      .select("id,shop_id,old_status,new_status,reason,note,created_at,changed_by")
      .eq("shop_id", shop.id)
      .order("created_at", { ascending: false })
      .limit(50);

    const logs = (logRows ?? []).map((row) => normalizeShopLogRow(row as Record<string, unknown>));

    return NextResponse.json({
      shop,
      logs,
      shops: isAdmin ? shops : undefined,
    });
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

    const { data: profile } = await admin.from("profiles").select("shop_id").eq("id", ctx.userId).single();
    const targetShopId = resolveTargetShopId(request, ctx, profile?.shop_id);
    if (!targetShopId) {
      return NextResponse.json(
        { error: "Specify shop_id or link the user profile to a shop." },
        { status: 400 },
      );
    }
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
      .select(SHOP_ROW_SELECT)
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
    return NextResponse.json({ shop: normalizeShopRow(updated as Record<string, unknown>) });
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
    const gate = await requirePermissionForApi(request, "update_shop_status", [
      "shop_manager",
      "admin",
      "super_admin",
    ]);
    if (!gate.ok) return gate.response;

    const ctx = await resolveShopManagerContext();
    const admin = createSupabaseAdminClient();
    const body = (await request.json()) as UpdateStatusBody;
    if (!allowedStatus.includes(body.status)) {
      return NextResponse.json({ error: "Invalid status value." }, { status: 400 });
    }

    const { data: profile } = await admin.from("profiles").select("shop_id").eq("id", ctx.userId).single();
    const targetShopId = resolveTargetShopId(request, ctx, profile?.shop_id);
    if (!targetShopId) {
      return NextResponse.json(
        { error: "Specify shop_id or link the user profile to a shop." },
        { status: 400 },
      );
    }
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
      .select(SHOP_ROW_SELECT)
      .single();
    if (error || !updated) return NextResponse.json({ error: error?.message || "Status update failed." }, { status: 400 });

    const logPayload: Record<string, unknown> = {
      shop_id: targetShopId,
      old_status: oldStatus,
      new_status: body.status,
      reason: body.reason || null,
      changed_by: ctx.userId,
    };
    const { error: logErr } = await admin.from("shop_status_logs").insert(logPayload);
    if (logErr) {
      logPayload.note = body.reason || null;
      delete logPayload.reason;
      const retry = await admin.from("shop_status_logs").insert(logPayload);
      if (retry.error) return NextResponse.json({ error: retry.error.message }, { status: 400 });
    }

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

    return NextResponse.json({ shop: normalizeShopRow(updated as Record<string, unknown>) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unauthorized";
    return NextResponse.json({ error: message }, { status: message === "Forbidden" ? 403 : 401 });
  }
}
