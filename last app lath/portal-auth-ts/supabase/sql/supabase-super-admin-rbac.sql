-- Super Admin RBAC: role permission matrix + per-user overrides + profile HR fields
-- Apply after public.profiles and public.is_super_admin() exist.
-- Review existing policies on public.profiles before deploying — merge with your tenant rules.

-- ── HR fields on profiles ─────────────────────────────────────────────────────
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists username text;
alter table public.profiles add column if not exists manager_profile_id uuid references public.profiles (id) on delete set null;

create unique index if not exists profiles_username_unique_ci on public.profiles (lower(username)) where username is not null;

comment on column public.profiles.phone is 'Contact phone for employee directory';
comment on column public.profiles.username is 'Optional login alias / handle';
comment on column public.profiles.manager_profile_id is 'Reports-to manager (same table)';

-- ── Role permission templates (editable from Super Admin UI) ──────────────────
create table if not exists public.portal_role_sets (
  role_slug text primary key,
  permission_keys text[] not null default '{}',
  page_slugs text[] not null default '{}',
  button_matrix jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

comment on table public.portal_role_sets is 'Optional overrides/unions with app defaults for KB portal RBAC';

-- ── Per-user permission deltas (+/-) ─────────────────────────────────────────
create table if not exists public.profile_permission_overrides (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  permission_key text not null,
  allowed boolean not null,
  note text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  primary key (profile_id, permission_key)
);

create index if not exists idx_profile_perm_overrides_profile on public.profile_permission_overrides (profile_id);

-- ── RLS ───────────────────────────────────────────────────────────────────────
alter table public.portal_role_sets enable row level security;
alter table public.profile_permission_overrides enable row level security;

drop policy if exists portal_role_sets_select_elevated on public.portal_role_sets;
create policy portal_role_sets_select_elevated on public.portal_role_sets for select using (public.is_admin_plus());

drop policy if exists portal_role_sets_write_super on public.portal_role_sets;
create policy portal_role_sets_write_super on public.portal_role_sets for all using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists profile_perm_overrides_select_self_or_super on public.profile_permission_overrides;
create policy profile_perm_overrides_select_self_or_super on public.profile_permission_overrides for select using (
  auth.uid() = profile_id or public.is_super_admin()
);

drop policy if exists profile_perm_overrides_write_super on public.profile_permission_overrides;
create policy profile_perm_overrides_write_super on public.profile_permission_overrides for all using (public.is_super_admin()) with check (public.is_super_admin());

-- ── Allow Super Admin to list/update HR fields on profiles ────────────────────
-- NOTE: If you already have conflicting UPDATE policies, combine conditions with OR.
drop policy if exists profiles_select_super_admin_all on public.profiles;
create policy profiles_select_super_admin_all on public.profiles for select using (
  public.is_super_admin()
);

drop policy if exists profiles_update_super_admin on public.profiles;
create policy profiles_update_super_admin on public.profiles for update using (public.is_super_admin()) with check (public.is_super_admin());
