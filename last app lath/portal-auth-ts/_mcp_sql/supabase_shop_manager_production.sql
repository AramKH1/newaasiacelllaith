-- Shop Manager production flow schema hardening

alter table public.profiles add column if not exists shop_id uuid;
alter table public.profiles add column if not exists team_scope text;

alter table public.shops
  add column if not exists current_status text not null default 'online',
  add column if not exists services text[] not null default '{}',
  add column if not exists opening_hours jsonb not null default '{}'::jsonb,
  add column if not exists notes text,
  add column if not exists manager_profile_id uuid references public.profiles(id) on delete set null,
  add column if not exists updated_by uuid references auth.users(id) on delete set null;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shops_current_status_chk') then
    alter table public.shops add constraint shops_current_status_chk check (current_status in ('online','issue','maintenance','degraded','offline'));
  end if;
end$$;

create table if not exists public.shop_status_logs (
  id bigserial primary key,
  shop_id uuid not null references public.shops(id) on delete cascade,
  old_status text,
  new_status text not null,
  reason text,
  changed_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_shop_status_logs_shop_created on public.shop_status_logs(shop_id, created_at desc);

alter table public.shop_status_logs enable row level security;

drop policy if exists shop_status_logs_select_ops on public.shop_status_logs;
create policy shop_status_logs_select_ops
on public.shop_status_logs
for select
using (
  public.is_admin_plus()
  or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'shop_manager'
      and p.shop_id = shop_status_logs.shop_id
  )
);

drop policy if exists shop_status_logs_insert_ops on public.shop_status_logs;
create policy shop_status_logs_insert_ops
on public.shop_status_logs
for insert
with check (
  public.is_admin_plus()
  or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'shop_manager'
      and p.shop_id = shop_status_logs.shop_id
  )
);

-- Optional RLS hardening on shops
alter table public.shops enable row level security;

drop policy if exists shops_select_ops on public.shops;
create policy shops_select_ops
on public.shops
for select
using (
  public.is_admin_plus()
  or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'shop_manager'
      and p.shop_id = shops.id
  )
);

drop policy if exists shops_update_ops on public.shops;
create policy shops_update_ops
on public.shops
for update
using (
  public.is_admin_plus()
  or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'shop_manager'
      and p.shop_id = shops.id
  )
)
with check (
  public.is_admin_plus()
  or exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'shop_manager'
      and p.shop_id = shops.id
  )
);
