import { AppRole, UserProfile } from "@/types/auth";
import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import { profileRoleAllowed, resolveApiAuth } from "./resolve-api-auth";

type RequireAuthResult = {
  userId: string;
  profile: UserProfile;
};

/**
 * SSR auth: resolves identity via Supabase session/cookies then loads profile from Postgres only.
 * No role is accepted from auxiliary cookies such as deprecated portal-dev-session.
 */
export async function requireAuth(allowedRoles?: AppRole[]): Promise<RequireAuthResult> {
  const resolved = await resolveApiAuth(undefined);
  if (!resolved.ok) redirect("/kb.html");

  if (!profileRoleAllowed(resolved.profile, allowedRoles)) {
    redirect("/unauthorized");
  }

  return { userId: resolved.userId, profile: resolved.profile };
}

/**
 * Route Handler auth: same resolution as `requireAuth` but supports `Authorization: Bearer` on `request`
 * and returns JSON failures (no redirects).
 */
export async function requireAuthForApi(
  request: Request | undefined,
  allowedRoles?: AppRole[],
): Promise<
  | { ok: true; userId: string; accessToken: string | undefined; profile: UserProfile }
  | { ok: false; response: NextResponse }
> {
  const resolved = await resolveApiAuth(request);
  if (!resolved.ok) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }
  if (!profileRoleAllowed(resolved.profile, allowedRoles)) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return {
    ok: true,
    userId: resolved.userId,
    accessToken: resolved.accessToken,
    profile: resolved.profile,
  };
}
