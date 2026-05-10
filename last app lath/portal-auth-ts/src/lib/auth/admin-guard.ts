import { AppRole } from "@/types/auth";
import { resolveApiAuth } from "./resolve-api-auth";
import { evaluatePermission, evaluatePermissionWithBearer } from "./require-permission";

export type AdminContext = {
  requesterId: string;
  /** From `profiles` — used only for coarse assignment rules (`canAssignRoleBy`), never as the authorization gate. */
  requesterRole: AppRole;
};

/**
 * Admin API guard: callers must satisfy `manage_users` in `get_effective_permissions` RPC output.
 * There is **no** pre-check against `profiles.role` before RPC — revocation via overrides disables admin UI even if stale role strings exist.
 */
export async function requireAdminContext(request?: Request): Promise<AdminContext> {
  const resolved = await resolveApiAuth(request);
  if (!resolved.ok) throw new Error("Unauthorized");

  const effective =
    resolved.accessToken != null && resolved.accessToken !== ""
      ? await evaluatePermissionWithBearer(resolved.accessToken, resolved.userId, "manage_users")
      : await evaluatePermission(resolved.userId, "manage_users");

  if (!effective) throw new Error("Forbidden");

  return {
    requesterId: resolved.userId,
    requesterRole: resolved.profile.role as AppRole,
  };
}

export function canAssignRoleBy(requesterRole: AppRole, targetRole: AppRole) {
  if (requesterRole === "super_admin") return true;
  if (requesterRole === "admin") return targetRole !== "super_admin";
  return false;
}
