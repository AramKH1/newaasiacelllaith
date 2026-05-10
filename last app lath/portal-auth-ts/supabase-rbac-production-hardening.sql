-- Production RBAC consistency: bump permission_version when role_templates change,
-- optional pg_notify hooks, transactional profile patch callable only by service_role.
-- Apply after supabase-rbac-permission-version.sql (profiles.permission_version exists).

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) role_permissions mutations MUST bump every affected user's permission_version
--    so get_effective_permissions output drift always matches versioning.
-- ═══════════════════════════════════════════════════════════════════════════
-- Delegates to public._portal_rbac_bump_version_for_role_slug (SECURITY DEFINER + logs).
-- Requires supabase-rbac-permission-version.sql helpers applied first.
create or replace function public.role_permissions_bump_affected_profiles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  slug_old text;
  slug_new text;
begin
  if tg_op = 'DELETE' then
    slug_old := old.role_slug;
    if slug_old is not null then
      perform public._portal_rbac_bump_version_for_role_slug('role_permissions', 'DELETE', slug_old);
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    slug_new := new.role_slug;
    if slug_new is not null then
      perform public._portal_rbac_bump_version_for_role_slug('role_permissions', 'INSERT', slug_new);
    end if;
    return new;
  end if;

  slug_old := old.role_slug;
  slug_new := new.role_slug;

  if slug_old is distinct from slug_new then
    if slug_old is not null then
      perform public._portal_rbac_bump_version_for_role_slug('role_permissions', 'UPDATE.slug_old', slug_old);
    end if;
    if slug_new is not null then
      perform public._portal_rbac_bump_version_for_role_slug('role_permissions', 'UPDATE.slug_new', slug_new);
    end if;
  elsif slug_new is not null then
    perform public._portal_rbac_bump_version_for_role_slug('role_permissions', 'UPDATE', slug_new);
  end if;

  return new;
end;
$$;

drop trigger if exists role_permissions_bump_profiles on public.role_permissions;
create trigger role_permissions_bump_profiles
after insert or update or delete on public.role_permissions
for each row
execute procedure public.role_permissions_bump_affected_profiles();

comment on function public.role_permissions_bump_affected_profiles() is
  'Ensures profiles.permission_version moves whenever normalized role_templates change — keeps RPC.effective in lockstep with version.';

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) Optional observability — AFTER profile version bump NOTIFY (Wal/CDC integrations)
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.profiles_permission_version_notify()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE'
     and new.permission_version is distinct from old.permission_version then
    perform pg_notify(
      'portal_rbac_version',
      json_build_object(
        'profile_id', new.id::text,
        'permission_version', new.permission_version
      )::text
    );
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_permission_version_notify on public.profiles;
create trigger profiles_permission_version_notify
after update on public.profiles
for each row
execute procedure public.profiles_permission_version_notify();

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) Atomic profile RBAC fields + role history in ONE transaction (service_role only)
--    Apply supabase-rbac-outbox.sql after this migration for audit v2 + rbac_outbox
--    and Edge dispatcher (replaces Next.js-side broadcast/ban/audit after RPC).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.service_profiles_apply_patch(
  p_profile_id uuid,
  p_actor_id uuid,
  p_patch jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_old_role public.app_role;
  v_new_role public.app_role;
  v_pv bigint;
  v_changed boolean := false;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  select role into v_old_role from public.profiles where id = p_profile_id for update;
  if v_old_role is null then
    raise exception 'profile not found';
  end if;

  update public.profiles
  set
    role = case when p_patch ? 'role' then (p_patch->>'role')::public.app_role else role end,
    is_active = case when p_patch ? 'is_active' then (p_patch->>'is_active')::boolean else is_active end,
    shop_id = case
      when p_patch ? 'shop_id' and p_patch->'shop_id' = 'null'::jsonb then null
      when p_patch ? 'shop_id' then (p_patch->>'shop_id')::uuid
      else shop_id
    end,
    team_scope = case when p_patch ? 'team_scope' then nullif(p_patch->>'team_scope', '') else team_scope end,
    full_name = case when p_patch ? 'full_name' then nullif(p_patch->>'full_name', '') else full_name end,
    phone = case when p_patch ? 'phone' then nullif(p_patch->>'phone', '') else phone end,
    username = case when p_patch ? 'username' then nullif(p_patch->>'username', '') else username end,
    manager_profile_id = case
      when p_patch ? 'manager_profile_id' and p_patch->'manager_profile_id' = 'null'::jsonb then null
      when p_patch ? 'manager_profile_id' then (p_patch->>'manager_profile_id')::uuid
      else manager_profile_id
    end,
    updated_by = p_actor_id
  where id = p_profile_id
  returning role, permission_version into v_new_role, v_pv;

  if v_old_role is distinct from v_new_role then
    v_changed := true;
    insert into public.profile_role_history (
      profile_id,
      old_role,
      new_role,
      reason,
      changed_by
    ) values (
      p_profile_id,
      v_old_role,
      v_new_role,
      coalesce(nullif(p_patch->>'role_change_reason', ''), 'service_profiles_apply_patch'),
      p_actor_id
    );
  end if;

  return jsonb_build_object(
    'permission_version', coalesce(v_pv, 0),
    'role_changed', v_changed,
    'role', v_new_role::text
  );
end;
$$;

comment on function public.service_profiles_apply_patch(uuid, uuid, jsonb) is
  'Transactional profile RBAC touch + role history. Invoked from trusted server (service_role) only.';

revoke all on function public.service_profiles_apply_patch(uuid, uuid, jsonb) from public;
grant execute on function public.service_profiles_apply_patch(uuid, uuid, jsonb) to service_role;
