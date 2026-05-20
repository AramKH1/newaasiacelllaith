-- ═══════════════════════════════════════════════════════════════════════════
-- RBAC permission_version bumps: SECURITY DEFINER + structured diagnostics
-- ═══════════════════════════════════════════════════════════════════════════
-- Fixes: bulk UPDATE public.profiles under trigger used to run as JWT invoker →
--   RLS could block touching other users → zero rows updated → no PV bump → no
--   rbac_outbox realtime_user_rbac → stale clients.
--
-- Greenfield: bodies are already in supabase-rbac-permission-version.sql + production-hardening.sql.
-- Existing production DB on older bump SQL: run this whole file once (idempotent CREATE OR REPLACE).
--
-- Logs:
--   * RAISE LOG  '[portal_rbac_pv_bump] …json…' — success path (Postgres logs)
--   * RAISE WARNING on zero-profile updates — silent failure sentinel
--
-- End-to-end verification (after changing portal_role_sets or role_permissions):
--   1) SELECT id, permission_version FROM public.profiles WHERE role::text = '<slug>' LIMIT 10;
--   2) SELECT * FROM rbac_outbox WHERE event_type = 'realtime_user_rbac' AND processed_at IS NULL ORDER BY created_at DESC LIMIT 20;
--   3) Edge function rbac-outbox-dispatch logs / HTTP response { claimed }
--   4) Browser: GET /api/auth/rbac-heartbeat — permission_version increments
--
-- INTERNAL HELPERS — not for direct RPC use — revoke execute from callers.
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public._portal_rbac_bump_version_for_role_slug(
  p_source text,
  p_tg_op text,
  p_slug text
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  cnt integer := 0;
  slug_count integer := 0;
  min_old bigint;
  max_old bigint;
  min_new bigint;
  max_new bigint;
begin
  if p_slug is null or length(trim(p_slug)) = 0 then
    return 0;
  end if;

  select count(*)::integer into slug_count from public.profiles p where p.role::text = p_slug;

  select min(p.permission_version), max(p.permission_version)
    into min_old, max_old
    from public.profiles p
    where p.role::text = p_slug;

  with touched as (
    update public.profiles p
    set permission_version = coalesce(p.permission_version, 0) + 1
    where p.role::text = p_slug
    returning p.permission_version as nv
  )
  select count(*)::integer, min(t.nv), max(t.nv) into cnt, min_new, max_new from touched t;

  if cnt > 0 then
    raise log '[portal_rbac_pv_bump] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'role_slug', p_slug,
        'profiles_matching_slug', slug_count,
        'profiles_updated', cnt,
        'min_old_permission_version', min_old,
        'max_old_permission_version', max_old,
        'min_new_permission_version', min_new,
        'max_new_permission_version', max_new,
        'rows_skipped', false
      )::text;
  else
    raise warning '[portal_rbac_pv_bump ZERO_ROWS] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'role_slug', p_slug,
        'profiles_matching_slug', slug_count,
        'profiles_updated', 0,
        'rows_skipped', true,
        'hint', slug_count::text || ' profiles exist for slug but ZERO updated — historically RLS/definer bug; patched via SECURITY DEFINER helper'
      )::text;

    raise log '[portal_rbac_pv_bump] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'role_slug', p_slug,
        'profiles_matching_slug', slug_count,
        'profiles_updated', 0,
        'rows_skipped', true,
        'warning', 'zero_profiles_updated'
      )::text;
  end if;

  return cnt;
end;
$$;

create or replace function public._portal_rbac_bump_version_for_profile_id(
  p_source text,
  p_tg_op text,
  p_uid uuid
)
returns integer
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  old_pv bigint;
  new_pv bigint;
  cnt integer := 0;
  exists_prior integer := 0;
begin
  if p_uid is null then
    return 0;
  end if;

  select count(*)::integer into exists_prior from public.profiles where id = p_uid;
  select p.permission_version into old_pv from public.profiles p where p.id = p_uid;

  update public.profiles
  set permission_version = coalesce(permission_version, 0) + 1
  where id = p_uid;

  get diagnostics cnt = row_count;

  select p.permission_version into new_pv from public.profiles p where p.id = p_uid;

  if cnt > 0 then
    raise log '[portal_rbac_pv_bump] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'profile_id', p_uid,
        'profiles_updated', cnt,
        'old_permission_version', old_pv,
        'new_permission_version', new_pv,
        'rows_skipped', false
      )::text;
  elsif exists_prior = 0 then
    raise warning '[portal_rbac_pv_bump ZERO_ROWS] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'profile_id', p_uid,
        'profiles_updated', 0,
        'rows_skipped', true,
        'hint', 'profile_id does not reference public.profiles — override row orphan?'
      )::text;

    raise log '[portal_rbac_pv_bump] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'profile_id', p_uid,
        'profiles_updated', 0,
        'rows_skipped', true
      )::text;
  else
    -- Row exists but UPDATE touched 0 — highly unexpected after SECURITY DEFINER
    raise warning '[portal_rbac_pv_bump ZERO_ROWS_UNEXPECTED] %',
      json_build_object(
        'layer', 'db_trigger',
        'source_table', p_source,
        'tg_op', p_tg_op,
        'profile_id', p_uid,
        'profiles_matching_id', exists_prior,
        'hint', 'Profile row existed but UPDATE returned 0 — investigate policies/constraints'
      )::text;
  end if;

  return cnt;
end;
$$;

revoke all on function public._portal_rbac_bump_version_for_role_slug(text, text, text) from public;
revoke all on function public._portal_rbac_bump_version_for_profile_id(text, text, uuid) from public;

-- ═══════════════════════════════════════════════════════════════════════════
-- TRIGGER WRAPPERS — SECURITY DEFINER + search_path=public (requirement for RLS bypass)
-- ═══════════════════════════════════════════════════════════════════════════

create or replace function public.profile_permission_overrides_bump_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid;
begin
  if tg_op = 'DELETE' then
    uid := old.profile_id;
  else
    uid := coalesce(new.profile_id, old.profile_id);
  end if;

  perform public._portal_rbac_bump_version_for_profile_id(
    'profile_permission_overrides',
    tg_op,
    uid
  );

  return coalesce(new, old);
end;
$$;

create or replace function public.portal_role_sets_bump_profiles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  slug text;
begin
  slug := coalesce(new.role_slug, old.role_slug);

  perform public._portal_rbac_bump_version_for_role_slug(
    'portal_role_sets',
    tg_op,
    slug
  );

  return coalesce(new, old);
end;
$$;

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

  -- UPDATE (same slug mutation, or slug rename crosses two cohorts)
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

comment on function public._portal_rbac_bump_version_for_role_slug(text, text, text) is
  'SECURITY DEFINER: bump profiles.permission_version for role slug; emits structured LOG/WARNING.';
comment on function public._portal_rbac_bump_version_for_profile_id(text, text, uuid) is
  'SECURITY DEFINER: bump one profile permission_version; emits structured LOG/WARNING.';

comment on function public.profile_permission_overrides_bump_profile() is
  'After override change — delegates to SECURITY DEFINER bump for profile id.';
comment on function public.portal_role_sets_bump_profiles() is
  'After portal_role_sets change — delegates SECURITY DEFINER bump for cohort by role slug.';
comment on function public.role_permissions_bump_affected_profiles() is
  'After role_permissions change — delegates SECURITY DEFINER bumps for affected slugs.';
