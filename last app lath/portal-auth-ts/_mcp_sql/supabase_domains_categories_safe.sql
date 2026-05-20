-- Safe bootstrap for domains/categories used by kb.html management.
-- Run once in Supabase SQL editor.

begin;

create table if not exists public.domains (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  domain_id uuid references public.domains(id) on delete cascade,
  slug text,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_domain_id on public.categories(domain_id);
create index if not exists idx_categories_name on public.categories(name);
create index if not exists idx_domains_name on public.domains(name);

alter table public.domains enable row level security;
alter table public.categories enable row level security;

drop policy if exists domains_read_auth on public.domains;
create policy domains_read_auth on public.domains for select using (auth.uid() is not null);

drop policy if exists domains_write_admin on public.domains;
create policy domains_write_admin on public.domains
  for all
  using (public.is_admin_plus())
  with check (public.is_admin_plus());

drop policy if exists categories_read_auth on public.categories;
create policy categories_read_auth on public.categories for select using (auth.uid() is not null);

drop policy if exists categories_write_admin on public.categories;
create policy categories_write_admin on public.categories
  for all
  using (public.is_admin_plus())
  with check (public.is_admin_plus());

alter publication supabase_realtime add table public.domains;
alter publication supabase_realtime add table public.categories;

commit;
