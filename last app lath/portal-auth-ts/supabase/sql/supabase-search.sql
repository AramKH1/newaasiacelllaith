-- Full-text search + analytics for Knowledge Base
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

create index if not exists idx_search_events_created_at on public.search_events(created_at desc);
create index if not exists idx_search_events_query on public.search_events(query);
create index if not exists idx_search_events_zero on public.search_events(has_results, created_at desc);

create index if not exists idx_articles_fts
on public.articles
using gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(summary,'') || ' ' || coalesce(body_markdown,'')));

create index if not exists idx_articles_tags_gin on public.articles using gin(tags);

create index if not exists idx_article_translations_fts
on public.article_translations
using gin (to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(summary,'') || ' ' || coalesce(body_markdown,'')));

create index if not exists idx_articles_status_cat_domain
on public.articles(status, category_id, domain_id, updated_at desc);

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
  id uuid,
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
  select case
    when coalesce(trim(p_query), '') = '' then null::tsquery
    else websearch_to_tsquery('simple', p_query)
  end as tsq
),
base as (
  select
    a.id,
    a.code,
    coalesce(at.title, a.title) as title,
    coalesce(at.summary, a.summary) as summary,
    a.status,
    a.updated_at,
    a.category_id,
    a.domain_id,
    to_tsvector('simple', coalesce(a.title,'') || ' ' || coalesce(a.summary,'') || ' ' || coalesce(a.body_markdown,'') || ' ' || coalesce(array_to_string(a.tags, ' '), '')) as vec_article,
    to_tsvector('simple', coalesce(at.title,'') || ' ' || coalesce(at.summary,'') || ' ' || coalesce(at.body_markdown,'')) as vec_trans
  from public.articles a
  left join lateral (
    select t.title, t.summary, t.body_markdown
    from public.article_translations t
    where t.article_id = a.id
      and (p_lang is null or t.lang_code = p_lang)
    order by case when t.lang_code = p_lang then 0 else 1 end
    limit 1
  ) at on true
  where (p_include_unpublished or a.status = 'published')
    and (p_status is null or a.status = p_status)
    and (p_category_id is null or a.category_id = p_category_id)
    and (p_domain_id is null or a.domain_id = p_domain_id)
)
select
  b.id, b.code, b.title, b.summary, b.status, b.updated_at, b.category_id, b.domain_id,
  (
    case
      when q.tsq is null then 0.1
      else greatest(
        ts_rank_cd(b.vec_article, q.tsq),
        ts_rank_cd(b.vec_trans, q.tsq) * 0.95
      )
    end
    + case when lower(coalesce(b.title,'')) like lower('%' || coalesce(p_query,'') || '%') then 0.2 else 0 end
    + (1.0 / (1.0 + extract(epoch from (now() - b.updated_at)) / 86400.0))::real * 0.1
  )::real as rank_score
from base b
cross join q
where q.tsq is null
   or b.vec_article @@ q.tsq
   or b.vec_trans @@ q.tsq
order by rank_score desc, b.updated_at desc
limit greatest(1, least(p_limit, 100))
offset greatest(0, p_offset);
$$;

alter table public.search_events enable row level security;

drop policy if exists search_events_insert_own on public.search_events;
create policy search_events_insert_own
on public.search_events
for insert
with check (auth.uid() is not null and (user_id is null or user_id = auth.uid()));

drop policy if exists search_events_admin_read on public.search_events;
create policy search_events_admin_read
on public.search_events
for select
using (public.is_admin_plus());
