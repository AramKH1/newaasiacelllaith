-- Required schema for Users Management module
alter table public.profiles add column if not exists is_active boolean not null default true;
alter table public.profiles add column if not exists team_scope text;
alter table public.profiles add column if not exists shop_id uuid;

create table if not exists public.profile_role_history (
  id bigserial primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  old_role public.app_role,
  new_role public.app_role not null,
  reason text,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null
);

alter table public.profile_role_history enable row level security;

drop policy if exists profile_role_history_select_admin on public.profile_role_history;
create policy profile_role_history_select_admin
on public.profile_role_history
for select
using (public.is_admin_plus());

drop policy if exists profile_role_history_insert_admin on public.profile_role_history;
create policy profile_role_history_insert_admin
on public.profile_role_history
for insert
with check (public.is_admin_plus());
