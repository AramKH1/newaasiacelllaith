/** Centralized authz query keys — invalidate on RBAC Realtime / mutations. */
export const authQueryKeys = {
  authorization: (userId: string) => ["authorization", userId] as const,
  adminUsers: () => ["admin", "users"] as const,
  adminRoleHistory: () => ["admin", "roleHistory"] as const,
};
