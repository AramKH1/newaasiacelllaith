import { NextRequest, NextResponse } from "next/server";
import { requirePermissionForApi } from "@/lib/auth/require-permission";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "view_articles", [
    "editor", "admin", "super_admin",
  ]);
  if (!auth.ok) return auth.response;

  const supabase = createSupabaseAdminClient();
  const [domains, categories] = await Promise.all([
    supabase.from("domains").select("id,name,slug,is_active").order("name"),
    supabase.from("categories").select("id,name,slug,domain_id").order("name"),
  ]);

  return NextResponse.json({
    domains: domains.data ?? [],
    categories: categories.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "edit_article", ["editor", "admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const body = await request.json() as { type: "domain" | "category"; name: string; slug?: string };
  const name = String(body.name || "").trim();
  if (!name) return NextResponse.json({ error: "Name is required" }, { status: 400 });

  const slug = String(body.slug || name).trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const supabase = createSupabaseAdminClient();

  if (body.type === "domain") {
    const { data, error } = await supabase.from("domains").insert({ name, slug }).select("id,name,slug").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ domain: data }, { status: 201 });
  }

  if (body.type === "category") {
    const domainId = (body as any).domain_id || null;
    const { data, error } = await supabase.from("categories").insert({ name, slug, domain_id: domainId }).select("id,name,slug,domain_id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ category: data }, { status: 201 });
  }

  return NextResponse.json({ error: "type must be 'domain' or 'category'" }, { status: 400 });
}

export async function PATCH(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "edit_article", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const body = await request.json() as { type: "domain" | "category"; id: string; name: string };
  const id = String(body.id || "").trim();
  const name = String(body.name || "").trim();
  if (!id || !name) return NextResponse.json({ error: "id and name required" }, { status: 400 });

  const supabase = createSupabaseAdminClient();
  const table = body.type === "domain" ? "domains" : "categories";
  const { error } = await supabase.from(table).update({ name }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const auth = await requirePermissionForApi(request, "edit_article", ["admin", "super_admin"]);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");
  const id = searchParams.get("id");
  if (!type || !id) return NextResponse.json({ error: "type and id required" }, { status: 400 });

  const supabase = createSupabaseAdminClient();
  const table = type === "domain" ? "domains" : "categories";
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  return NextResponse.json({ ok: true });
}
