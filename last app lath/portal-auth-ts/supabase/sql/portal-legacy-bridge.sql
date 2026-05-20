-- Bridge migration for existing Asiacell schema (bigint articles) + portal-auth-ts API expectations.
-- Safe to re-run.

-- Notifications (missing in legacy DB)
create table if not exists public.notifications (
  id bigserial primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  body text,
  is_read boolean not null default false,
  read_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

create index if not exists idx_notifications_profile_read on public.notifications(profile_id, is_read, created_at desc);
alter table public.notifications enable row level security;

drop policy if exists notifications_select_own on public.notifications;
create policy notifications_select_own on public.notifications for select using (profile_id = auth.uid());
drop policy if exists notifications_update_own on public.notifications;
create policy notifications_update_own on public.notifications for update using (profile_id = auth.uid()) with check (profile_id = auth.uid());
drop policy if exists notifications_insert_admin on public.notifications;
create policy notifications_insert_admin on public.notifications for insert with check (public.is_admin_plus());

-- Article columns expected by Next.js API (keep bigint id)
alter table public.articles add column if not exists code text;
alter table public.articles add column if not exists summary text;
alter table public.articles add column if not exists category_id uuid references public.categories(id) on delete set null;
alter table public.articles add column if not exists domain_id uuid references public.domains(id) on delete set null;
alter table public.articles add column if not exists body_markdown text;

update public.articles set code = coalesce(code, article_code) where code is null and article_code is not null;
update public.articles set summary = coalesce(summary, excerpt) where summary is null and excerpt is not null;
update public.articles set body_markdown = coalesce(body_markdown, script_en, script_ar, '') where body_markdown is null;

create index if not exists idx_articles_code on public.articles(code);
create index if not exists idx_articles_status_updated on public.articles(status, updated_at desc);

-- Translations table (optional; search falls back to base columns)
create table if not exists public.article_translations (
  id bigserial primary key,
  article_id bigint not null references public.articles(id) on delete cascade,
  lang_code text not null,
  title text,
  summary text,
  body_markdown text,
  unique(article_id, lang_code)
);

alter table public.article_translations enable row level security;
drop policy if exists article_translations_read_auth on public.article_translations;
create policy article_translations_read_auth on public.article_translations for select using (auth.uid() is not null);

-- Search analytics
create extension if not exists pg_trgm;
create table if not exists public.search_events (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  query text not null,
  lang_code text,
  filters jsonb not null default '{}'::jsonb,
  result_count int not null default 0,
  duration_ms int not null default 0,
  has_results boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.search_events enable row level security;
drop policy if exists search_events_insert_own on public.search_events;
create policy search_events_insert_own on public.search_events for insert with check (auth.uid() is not null and (user_id is null or user_id = auth.uid()));
drop policy if exists search_events_admin_read on public.search_events;
create policy search_events_admin_read on public.search_events for select using (public.is_admin_plus());

-- Adapted search RPC (bigint article ids; uuid return cast for API compatibility)
create or replace function public.search_kb_articles(
  p_query text,
  p_lang text default null,
  p_status text default null,
  p_category_id uuid default null,
  p_domain_id uuid default null,
  p_limit int default 20,
  p_offset int default 0,
  p_include_unpublished boolean default false
)
returns table (
  id bigint,
  code text,
  title text,
  summary text,
  status text,
  updated_at timestamptz,
  category_id uuid,
  domain_id uuid,
  rank_score real
)
language sql
stable
set search_path = public
as $$
with q as (
  select case when coalesce(trim(p_query), '') = '' then null::tsquery else websearch_to_tsquery('simple', p_query) end as tsq
),
base as (
  select
    a.id,
    coalesce(a.code, a.article_code) as code,
    coalesce(at.title, a.title) as title,
    coalesce(at.summary, a.summary, a.excerpt) as summary,
    a.status,
    a.updated_at,
    a.category_id,
    a.domain_id,
    to_tsvector('simple',
      coalesce(a.title,'') || ' ' || coalesce(a.summary, a.excerpt,'') || ' ' ||
      coalesce(a.body_markdown, a.script_en, a.script_ar, '') || ' ' ||
      coalesce(array_to_string(a.tags, ' '), '')
    ) as vec_article,
    to_tsvector('simple', coalesce(at.title,'') || ' ' || coalesce(at.summary,'') || ' ' || coalesce(at.body_markdown,'')) as vec_trans
  from public.articles a
  left join lateral (
    select t.title, t.summary, t.body_markdown
    from public.article_translations t
    where t.article_id = a.id and (p_lang is null or t.lang_code = p_lang)
    order by case when t.lang_code = p_lang then 0 else 1 end
    limit 1
  ) at on true
  where (p_include_unpublished or a.status = 'published')
    and (p_status is null or a.status = p_status)
    and (p_category_id is null or a.category_id = p_category_id)
    and (p_domain_id is null or a.domain_id = p_domain_id)
)
select
  b.id,
  b.code, b.title, b.summary, b.status, b.updated_at, b.category_id, b.domain_id,
  (
    case when q.tsq is null then 0.1 else greatest(ts_rank_cd(b.vec_article, q.tsq), ts_rank_cd(b.vec_trans, q.tsq) * 0.95) end
    + case when lower(coalesce(b.title,'')) like lower('%' || coalesce(p_query,'') || '%') then 0.2 else 0 end
    + (1.0 / (1.0 + extract(epoch from (now() - b.updated_at)) / 86400.0))::real * 0.1
  )::real as rank_score
from base b
cross join q
where q.tsq is null or b.vec_article @@ q.tsq or b.vec_trans @@ q.tsq
order by rank_score desc, b.updated_at desc
limit greatest(1, least(p_limit, 100))
offset greatest(0, p_offset);
$$;

grant execute on function public.search_kb_articles(text, text, text, uuid, uuid, int, int, boolean) to authenticated, service_role;
