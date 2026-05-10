import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSupabasePublicEnv } from "@/lib/supabase/public-config";
import { AppRole, UserProfile } from "@/types/auth";
import { redirect } from "next/navigation";
import { getBearerFromRequest } from "./resolve-api-auth";
import { requireAuth, requireAuthForApi } from "./require-auth";

export type EffectiveAuthzPayload = {
  version: number;
  permissions: Record<string, boolean>;
};

function parseEffectivePayload(data: unknown): EffectiveAuthzPayload | null {
  if (!data || typeof data !== "object") return null;
  const o = data as Record<string, unknown>;
  const permissions = o.permissions as Record<string, boolean> | undefined;
  const version = Number(o.version);
  if (!permissions || Number.isNaN(version)) return null;
  return { version, permissions };
}

async function rpcGetEffectivePermissions(request: Request | undefined, userId: string) {
  const bearer = getBearerFromRequest(request);
  const { url, anon } = getSupabasePublicEnv();

  if (bearer && url && anon) {
    const client = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
    });
    return client.rpc("get_effective_permissions", { p_target: userId });
  }

  const supabase = await createSupabaseServerClient();
  return supabase.rpc("get_effective_permissions", { p_target: userId });
}

/**
 * Loads the signed-in user's profile + effective permissions strictly from Postgres (RPC).
 * Never trusts cookies or localStorage for permission keys.
 */
export async function requirePermission(
  permissionKey: string,
  allowedRoles?: Parameters<typeof requireAuth>[0],
): Promise<{ userId: string; profile: UserProfile; effective: EffectiveAuthzPayload }> {
  const base = await requireAuth(allowedRoles);
  const { data, error } = await rpcGetEffectivePermissions(undefined, base.userId);

  if (error) {
    console.error("[authz] get_effective_permissions failed — apply supabase-rbac-permission-version.sql:", error.message);
    redirect("/unauthorized");
  }

  const effective = parseEffectivePayload(data);
  if (!effective?.permissions?.[permissionKey]) {
    redirect("/unauthorized");
  }

  return { userId: base.userId, profile: base.profile, effective };
}

/** Route Handler: DB permission check + Bearer/cookie aware RPC. Returns 401/403/503 JSON instead of redirects. */
export async function requirePermissionForApi(
  request: Request | undefined,
  permissionKey: string,
  allowedRoles?: AppRole[],
): Promise<
  | { ok: true; userId: string; profile: UserProfile; effective: EffectiveAuthzPayload }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireAuthForApi(request, allowedRoles);
  if (!auth.ok) return auth;

  const { data, error } = await rpcGetEffectivePermissions(request, auth.userId);
  if (error) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: error.message, hint: "Run supabase-rbac-permission-version.sql if RPC is missing." },
        { status: 503 },
      ),
    };
  }

  const effective = parseEffectivePayload(data);
  if (!effective?.permissions?.[permissionKey]) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  const profileVersion = Number(auth.profile.permission_version ?? 0);
  if (profileVersion !== effective.version) {
    console.warn("[authz] permission_version mismatch profile vs RPC — using RPC", {
      profileVersion,
      effectiveVersion: effective.version,
      userId: auth.userId,
    });
  }

  return { ok: true, userId: auth.userId, profile: auth.profile, effective };
}

/** Same as requirePermission but returns null instead of redirect (for APIs) — cookie session only. */
export async function evaluatePermission(userId: string, permissionKey: string): Promise<EffectiveAuthzPayload | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_effective_permissions", { p_target: userId });
  if (error || !data) return null;
  const effective = parseEffectivePayload(data);
  if (!effective?.permissions?.[permissionKey]) return null;
  return effective;
}

/** Bearer-aware permission check for services that already validated the user (e.g. admin guard). */
export async function evaluatePermissionWithBearer(
  accessToken: string,
  userId: string,
  permissionKey: string,
): Promise<EffectiveAuthzPayload | null> {
  const { url, anon } = getSupabasePublicEnv();
  if (!url || !anon) return null;
  const client = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data, error } = await client.rpc("get_effective_permissions", { p_target: userId });
  if (error || !data) return null;
  const effective = parseEffectivePayload(data);
  if (!effective?.permissions?.[permissionKey]) return null;
  return effective;
}
