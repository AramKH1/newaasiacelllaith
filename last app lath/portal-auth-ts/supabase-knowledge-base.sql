-- Knowledge Base schema extensions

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

alter table public.articles add column if not exists domain_id uuid references public.domains(id) on delete set null;
alter table public.articles add column if not exists version int not null default 1;

create table if not exists public.article_relations (
  id bigserial primary key,
  article_id uuid not null references public.articles(id) on delete cascade,
  related_article_id uuid not null references public.articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  unique(article_id, related_article_id),
  check (article_id <> related_article_id)
);

create table if not exists public.article_versions (
  id bigserial primary key,
  article_id uuid not null references public.articles(id) on delete cascade,
  version_no int not null,
  snapshot jsonb not null,
  change_type text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users(id) on delete set null,
  unique(article_id, version_no)
);

create index if not exists idx_articles_status_updated on public.articles(status, updated_at desc);
create index if not exists idx_articles_category_domain on public.articles(category_id, domain_id);
create index if not exists idx_article_versions_article_changed on public.article_versions(article_id, changed_at desc);
create index if not exists idx_article_relations_article on public.article_relations(article_id);

-- RLS
alter table public.domains enable row level security;
alter table public.article_relations enable row level security;
alter table public.article_versions enable row level security;

drop policy if exists domains_read_auth on public.domains;
create policy domains_read_auth on public.domains for select using (auth.uid() is not null);
drop policy if exists domains_write_admin on public.domains;
create policy domains_write_admin on public.domains for all using (public.is_admin_plus()) with check (public.is_admin_plus());

drop policy if exists article_relations_read_auth on public.article_relations;
create policy article_relations_read_auth on public.article_relations for select using (auth.uid() is not null);
drop policy if exists article_relations_write_editor on public.article_relations;
create policy article_relations_write_editor on public.article_relations for all using (public.is_editor_plus()) with check (public.is_editor_plus());

drop policy if exists article_versions_read_editor on public.article_versions;
create policy article_versions_read_editor on public.article_versions for select using (public.is_editor_plus());
drop policy if exists article_versions_insert_editor on public.article_versions;
create policy article_versions_insert_editor on public.article_versions for insert with check (public.is_editor_plus());

-- Optional seed domains
insert into public.domains (slug, name, description)
values
  ('crm-customer', 'CRM & Customer', 'Customer operations and CRM workflows'),
  ('billing', 'Billing', 'Billing and payment operational knowledge'),
  ('network-noc', 'Network & NOC', 'Network and technical support knowledge')
on conflict (slug) do nothing;
