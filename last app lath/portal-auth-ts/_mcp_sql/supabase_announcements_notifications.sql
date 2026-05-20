-- Announcements + Notifications production hardening

alter table public.announcements
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz,
  add column if not exists target_roles text[] not null default '{}',
  add column if not exists display_on text not null default 'both',
  add column if not exists updated_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'announcements_display_on_chk') then
    alter table public.announcements
      add constraint announcements_display_on_chk check (display_on in ('ticker','announcements','both'));
  end if;
end$$;

alter table public.notifications
  add column if not exists read_at timestamptz,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists created_by uuid references auth.users(id) on delete set null;

create index if not exists idx_announcements_schedule on public.announcements(is_active, starts_at, ends_at, updated_at desc);
create index if not exists idx_notifications_profile_read on public.notifications(profile_id, is_read, created_at desc);

alter table public.announcements enable row level security;
alter table public.notifications enable row level security;

drop policy if exists announcements_read_auth on public.announcements;
create policy announcements_read_auth
on public.announcements
for select
using (auth.uid() is not null);

drop policy if exists announcements_write_admin on public.announcements;
create policy announcements_write_admin
on public.announcements
for all
using (public.is_admin_plus())
with check (public.is_admin_plus());

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own
on public.notifications
for select
using (profile_id = auth.uid());

drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own
on public.notifications
for update
using (profile_id = auth.uid())
with check (profile_id = auth.uid());

drop policy if exists notifications_insert_admin on public.notifications;
create policy notifications_insert_admin
on public.notifications
for insert
with check (public.is_admin_plus());
