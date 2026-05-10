"use client";

import { authQueryKeys } from "@/lib/query/auth-query-keys";
import { AppRole } from "@/types/auth";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

type ManagedUser = {
  id: string;
  email: string | null;
  full_name: string | null;
  role: AppRole;
  shop_id: string | null;
  is_active: boolean;
  team_scope: string | null;
  updated_at?: string | null;
};

type RoleHistory = {
  id: number;
  profile_id: string;
  old_role: AppRole | null;
  new_role: AppRole;
  reason: string | null;
  changed_at: string;
};

const roles: AppRole[] = [
  "agent",
  "editor",
  "admin",
  "super_admin",
  "shop_manager",
  "manager",
  "team_leader",
  "employee",
  "support",
  "moderator",
];

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: "no-store", credentials: "include" });
  const json = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error((json as { error?: string }).error || res.statusText);
  return json as T;
}

export function UsersAdminClient() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string>("");

  const usersQuery = useQuery({
    queryKey: authQueryKeys.adminUsers(),
    queryFn: () => fetchJson<{ users: ManagedUser[] }>("/api/admin/users"),
    staleTime: 0,
  });

  const historyQuery = useQuery({
    queryKey: authQueryKeys.adminRoleHistory(),
    queryFn: () => fetchJson<{ history: RoleHistory[] }>("/api/admin/users/history"),
    staleTime: 0,
  });

  const users = useMemo(() => usersQuery.data?.users ?? [], [usersQuery.data?.users]);
  const history = useMemo(() => historyQuery.data?.history ?? [], [historyQuery.data?.history]);
  const loading = usersQuery.isFetching || historyQuery.isFetching;

  const invalidateRoster = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: authQueryKeys.adminUsers() }),
      queryClient.invalidateQueries({ queryKey: authQueryKeys.adminRoleHistory() }),
    ]);

  const createMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      fetchJson<{ ok?: boolean }>("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setMessage("User created.");
      await invalidateRoster();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const inviteMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      fetchJson("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setMessage("Invitation sent.");
      await invalidateRoster();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  const patchMut = useMutation({
    mutationFn: ({ userId, patch }: { userId: string; patch: Partial<ManagedUser> }) =>
      fetchJson(`/api/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      }),
    onSuccess: async () => {
      setMessage("User updated.");
      await invalidateRoster();
    },
    onError: (e: Error) => setMessage(e.message),
  });

  async function createUser(formData: FormData) {
    setMessage("");
    createMut.mutate({
      email: String(formData.get("email") || ""),
      password: String(formData.get("password") || ""),
      full_name: String(formData.get("full_name") || ""),
      role: String(formData.get("role") || "agent"),
      shop_id: String(formData.get("shop_id") || "") || null,
      team_scope: String(formData.get("team_scope") || "") || null,
    });
  }

  async function inviteUser(formData: FormData) {
    setMessage("");
    inviteMut.mutate({
      email: String(formData.get("invite_email") || ""),
      full_name: String(formData.get("invite_full_name") || ""),
      role: String(formData.get("invite_role") || "agent"),
      shop_id: String(formData.get("invite_shop_id") || "") || null,
      team_scope: String(formData.get("invite_team_scope") || "") || null,
    });
  }

  function updateUser(userId: string, patch: Partial<ManagedUser>) {
    setMessage("");
    patchMut.mutate({ userId, patch });
  }

  const busy =
    loading || createMut.isPending || inviteMut.isPending || patchMut.isPending || usersQuery.isPending;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      {message ? <div className="card">{message}</div> : null}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Create User</h3>
        <form action={createUser} style={{ display: "grid", gap: 8 }}>
          <input name="email" type="email" placeholder="email" required />
          <input name="password" type="password" placeholder="temporary password" required />
          <input name="full_name" placeholder="full name" required />
          <select name="role" defaultValue="agent">
            {roles.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          <input name="shop_id" placeholder="shop_id (optional)" />
          <input name="team_scope" placeholder="team scope (optional)" />
          <button type="submit" disabled={busy}>
            Create User
          </button>
        </form>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Invite User</h3>
        <form action={inviteUser} style={{ display: "grid", gap: 8 }}>
          <input name="invite_email" type="email" placeholder="email" required />
          <input name="invite_full_name" placeholder="full name (optional)" />
          <select name="invite_role" defaultValue="agent">
            {roles.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
          <input name="invite_shop_id" placeholder="shop_id (optional)" />
          <input name="invite_team_scope" placeholder="team scope (optional)" />
          <button type="submit" disabled={busy}>
            Send Invite
          </button>
        </form>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Users</h3>
        <div style={{ display: "grid", gap: 10 }}>
          {users.map((user) => (
            <div key={user.id} className="card" style={{ padding: 12 }}>
              <strong>{user.full_name || user.email}</strong>
              <p className="muted">{user.email}</p>
              <p className="muted">
                shop_id: {user.shop_id || "-"} · scope: {user.team_scope || "-"}
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select
                  defaultValue={user.role}
                  onChange={(e) => void updateUser(user.id, { role: e.target.value as AppRole })}
                >
                  {roles.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={() => void updateUser(user.id, { is_active: !user.is_active })}>
                  {user.is_active ? "Disable" : "Activate"}
                </button>
              </div>
            </div>
          ))}
          {!users.length ? <div className="muted">No users found.</div> : null}
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Role Change History</h3>
        <div style={{ display: "grid", gap: 8 }}>
          {history.map((item) => (
            <div key={item.id} className="card" style={{ padding: 10 }}>
              <strong>{item.profile_id}</strong>
              <p className="muted">
                {item.old_role || "-"} → {item.new_role} · {new Date(item.changed_at).toLocaleString()}
              </p>
              <p>{item.reason || "-"}</p>
            </div>
          ))}
          {!history.length ? <div className="muted">No role history yet.</div> : null}
        </div>
      </div>
    </div>
  );
}
