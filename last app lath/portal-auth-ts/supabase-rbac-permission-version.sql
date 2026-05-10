-- RBAC: permission_version, normalized role_permissions, effective permissions RPC, triggers
-- Apply in Supabase SQL Editor after `profiles`, `portal_role_sets`, `profile_permission_overrides` exist.
-- Requires: public.app_role enum, public.is_super_admin() (from your base schema).

-- ── 1) Version column on profiles ───────────────────────────────────────────
alter table public.profiles
  add column if not exists permission_version bigint not null default 0;

comment on column public.profiles.permission_version is 'Incremented on any RBAC-relevant change; clients refetch when it changes.';

-- ── 2) Normalized role → permission map (source of truth for defaults) ─────────
create table if not exists public.role_permissions (
  role_slug text not null,
  permission_key text not null,
  primary key (role_slug, permission_key)
);

comment on table public.role_permissions is 'Default permission keys per role; unioned with portal_role_sets and user overrides.';

alter table public.role_permissions enable row level security;

drop policy if exists role_permissions_read_auth on public.role_permissions;
create policy role_permissions_read_auth on public.role_permissions for select using (auth.uid() is not null);

drop policy if exists role_permissions_write_super on public.role_permissions;
create policy role_permissions_write_super on public.role_permissions for all using (public.is_super_admin()) with check (public.is_super_admin());

-- Seed defaults (align with KB portal + admin surfaces)
insert into public.role_permissions (role_slug, permission_key) values
  ('agent','view_dashboard'),('agent','view_articles'),('agent','view_systems'),('agent','view_decision_trees'),
  ('agent','view_bookmarks'),('agent','view_live_ai'),('agent','view_shops'),('agent','btn_article_print'),
  ('agent','submit_article_feedback'),
  ('editor','view_dashboard'),('editor','view_articles'),('editor','view_systems'),('editor','view_decision_trees'),
  ('editor','view_bookmarks'),('editor','view_live_ai'),('editor','view_shops'),('editor','create_article'),
  ('editor','edit_article'),('editor','review_article'),('editor','view_agent_feedback'),('editor','publish_article'),('editor','btn_article_add'),
  ('editor','btn_article_edit'),('editor','btn_article_export'),('editor','btn_article_print'),
  ('admin','view_dashboard'),('admin','view_articles'),('admin','view_systems'),('admin','view_decision_trees'),
  ('admin','view_bookmarks'),('admin','view_live_ai'),('admin','view_shops'),('admin','view_analytics'),
  ('admin','view_admin_shell'),('admin','create_article'),('admin','edit_article'),('admin','delete_article'),
  ('admin','publish_article'),('admin','review_article'),('admin','manage_categories'),('admin','manage_apps'),
  ('admin','manage_shops'),('admin','update_shop_status'),('admin','manage_users'),('admin','view_audit_logs'),
  ('admin','manage_settings'),('admin','view_agent_feedback'),('admin','btn_article_add'),('admin','btn_article_edit'),('admin','btn_article_delete'),
  ('admin','btn_article_export'),('admin','btn_article_print'),('admin','btn_bulk_delete'),
  ('super_admin','view_dashboard'),('super_admin','view_articles'),('super_admin','view_systems'),
  ('super_admin','view_decision_trees'),('super_admin','view_bookmarks'),('super_admin','view_live_ai'),
  ('super_admin','view_shops'),('super_admin','view_analytics'),('super_admin','view_admin_shell'),
  ('super_admin','create_article'),('super_admin','edit_article'),('super_admin','delete_article'),
  ('super_admin','publish_article'),('super_admin','review_article'),('super_admin','manage_categories'),
  ('super_admin','manage_apps'),('super_admin','manage_shops'),('super_admin','update_shop_status'),
  ('super_admin','manage_users'),('super_admin','manage_employees'),('super_admin','manage_roles'),
  ('super_admin','manage_permissions'),('super_admin','view_audit_logs'),('super_admin','manage_settings'),
  ('super_admin','view_agent_feedback'),
  ('super_admin','btn_article_add'),('super_admin','btn_article_edit'),('super_admin','btn_article_delete'),
  ('super_admin','btn_article_export'),('super_admin','btn_article_print'),('super_admin','btn_bulk_delete'),
  ('shop_manager','view_dashboard'),('shop_manager','view_articles'),('shop_manager','view_shops'),
  ('shop_manager','update_shop_status'),('shop_manager','btn_article_print')
on conflict do nothing;

-- ── 3) Effective permissions JSON (DB is source of truth) ─────────────────────
create or replace function public.get_effective_permissions(p_target uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  r text;
  v bigint;
  keys text[] := array[]::text[];
  pr_extra text[];
  k text;
  j jsonb := '{}'::jsonb;
  denied boolean;
  rec record;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  if auth.uid() <> p_target and not public.is_super_admin() then
    raise exception 'forbidden';
  end if;

  select p.role::text, p.permission_version into r, v from public.profiles p where p.id = p_target;
  if r is null then
    return jsonb_build_object('version', 0, 'permissions', '{}'::jsonb);
  end if;

  select coalesce(array_agg(rp.permission_key), array[]::text[])
  into keys
  from public.role_permissions rp
  where rp.role_slug = r;

  select permission_keys into pr_extra from public.portal_role_sets where role_slug = r limit 1;
  if pr_extra is not null and cardinality(pr_extra) > 0 then
    keys := (
      select coalesce(array_agg(distinct x), array[]::text[])
      from unnest(coalesce(keys, array[]::text[]) || coalesce(pr_extra, array[]::text[])) as x
    );
  end if;

  if keys is null then keys := array[]::text[]; end if;

  foreach k in array keys loop
    select exists (
      select 1 from public.profile_permission_overrides o
      where o.profile_id = p_target and o.permission_key = k and o.allowed = false
    ) into denied;
    if not denied then
      j := j || jsonb_build_object(k, true);
    end if;
  end loop;

  FOR rec IN
    SELECT o.permission_key AS pk
    FROM public.profile_permission_overrides o
    WHERE o.profile_id = p_target AND o.allowed = true
  LOOP
    j := j || jsonb_build_object(rec.pk, true);
  END LOOP;

  return jsonb_build_object('version', v, 'permissions', j);
end;
$$;

comment on function public.get_effective_permissions(uuid) is 'Returns { version, permissions: { key: true } }. Caller must be self or super_admin.';

revoke all on function public.get_effective_permissions(uuid) from public;
grant execute on function public.get_effective_permissions(uuid) to authenticated, service_role;

-- ── 4) Triggers — bump permission_version on RBAC-relevant writes ────────────
create or replace function public.profiles_bump_permission_version()
returns trigger
language plpgsql
as $$
begin
  if tg_op <> 'UPDATE' then
    return coalesce(new, old);
  end if;
  if old.role is distinct from new.role
     or old.is_active is distinct from new.is_active
     or old.shop_id is distinct from new.shop_id
     or old.team_scope is distinct from new.team_scope
  then
    new.permission_version := coalesce(old.permission_version, 0) + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_permission_version_touch on public.profiles;
create trigger profiles_permission_version_touch
before update on public.profiles
for each row
execute procedure public.profiles_bump_permission_version();

-- SECURITY DEFINER helpers: bulk / single profile.permission_version bumps + structured logs.
-- See also: supabase/sql-patches/rbac-bump-triggers-security-definer-instrumented.sql (same bodies).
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

drop trigger if exists profile_perm_override_bump on public.profile_permission_overrides;
create trigger profile_perm_override_bump
after insert or update or delete on public.profile_permission_overrides
for each row
execute procedure public.profile_permission_overrides_bump_profile();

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

drop trigger if exists portal_role_sets_bump on public.portal_role_sets;
create trigger portal_role_sets_bump
after insert or update or delete on public.portal_role_sets
for each row
execute procedure public.portal_role_sets_bump_profiles();
