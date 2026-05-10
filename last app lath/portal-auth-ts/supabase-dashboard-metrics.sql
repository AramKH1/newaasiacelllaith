-- Dashboard metrics schema and RPCs
-- Applied via MCP on 2026-05-06; kept as migration source of truth.

begin;

create table if not exists public.search_logs (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  query_text text not null,
  results_count int not null default 0,
  source text not null default 'portal',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_interactions (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  article_id bigint references public.articles(id) on delete set null,
  prompt text,
  response_text text,
  is_accepted boolean,
  rating text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.article_feedback (
  id bigserial primary key,
  article_id bigint references public.articles(id) on delete cascade,
  -- nullable: UI may reference article codes not yet in DB; metadata.article_code holds the code
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending',
  feedback_type text,
  comment text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.bookmarks (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  article_id bigint not null references public.articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, article_id)
);

create table if not exists public.shop_status_logs (
  id bigserial primary key,
  shop_id bigint not null references public.shops(id) on delete cascade,
  old_status text,
  new_status text not null,
  changed_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.user_activity_logs (
  id bigserial primary key,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null,
  entity text,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.decision_trees (
  id bigserial primary key,
  slug text not null unique,
  title text not null,
  tree_data jsonb not null,
  is_active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_search_logs_created_at on public.search_logs(created_at desc);
create index if not exists idx_search_logs_zero on public.search_logs(results_count, created_at desc);
create index if not exists idx_ai_interactions_created_at on public.ai_interactions(created_at desc);
create index if not exists idx_article_feedback_status on public.article_feedback(status, created_at desc);
create index if not exists idx_bookmarks_article on public.bookmarks(article_id, created_at desc);
create index if not exists idx_shop_status_logs_shop on public.shop_status_logs(shop_id, created_at desc);
create index if not exists idx_user_activity_logs_created on public.user_activity_logs(created_at desc);
create index if not exists idx_decision_trees_active on public.decision_trees(is_active, updated_at desc);

-- RLS
alter table public.search_logs enable row level security;
alter table public.ai_interactions enable row level security;
alter table public.article_feedback enable row level security;
alter table public.bookmarks enable row level security;
alter table public.shop_status_logs enable row level security;
alter table public.user_activity_logs enable row level security;
alter table public.decision_trees enable row level security;

drop policy if exists search_logs_select_admin on public.search_logs;
create policy search_logs_select_admin on public.search_logs for select using (public.is_admin_plus());
drop policy if exists search_logs_insert_auth on public.search_logs;
create policy search_logs_insert_auth on public.search_logs for insert with check (auth.uid() is not null);

drop policy if exists ai_interactions_select_admin on public.ai_interactions;
create policy ai_interactions_select_admin on public.ai_interactions for select using (public.is_admin_plus());
drop policy if exists ai_interactions_insert_auth on public.ai_interactions;
create policy ai_interactions_insert_auth on public.ai_interactions for insert with check (auth.uid() is not null and (user_id is null or user_id = auth.uid()));

drop policy if exists article_feedback_select_admin on public.article_feedback;
drop policy if exists article_feedback_select_staff on public.article_feedback;
create policy article_feedback_select_staff on public.article_feedback for select using (public.is_admin_plus() or public.is_editor_plus());
drop policy if exists article_feedback_insert_auth on public.article_feedback;
create policy article_feedback_insert_auth on public.article_feedback for insert with check (auth.uid() is not null and (user_id is null or user_id = auth.uid()));

drop policy if exists bookmarks_select_own_or_admin on public.bookmarks;
create policy bookmarks_select_own_or_admin on public.bookmarks for select using (user_id = auth.uid() or public.is_admin_plus());
drop policy if exists bookmarks_insert_own on public.bookmarks;
create policy bookmarks_insert_own on public.bookmarks for insert with check (user_id = auth.uid());
drop policy if exists bookmarks_delete_own_or_admin on public.bookmarks;
create policy bookmarks_delete_own_or_admin on public.bookmarks for delete using (user_id = auth.uid() or public.is_admin_plus());

drop policy if exists shop_status_logs_select_admin_plus on public.shop_status_logs;
create policy shop_status_logs_select_admin_plus on public.shop_status_logs for select using (public.is_admin_plus());
drop policy if exists shop_status_logs_insert_auth on public.shop_status_logs;
create policy shop_status_logs_insert_auth on public.shop_status_logs for insert with check (auth.uid() is not null);

drop policy if exists user_activity_logs_select_admin on public.user_activity_logs;
create policy user_activity_logs_select_admin on public.user_activity_logs for select using (public.is_admin_plus());
drop policy if exists user_activity_logs_insert_auth on public.user_activity_logs;
create policy user_activity_logs_insert_auth on public.user_activity_logs for insert with check (auth.uid() is not null);

drop policy if exists decision_trees_select_editor_plus on public.decision_trees;
create policy decision_trees_select_editor_plus on public.decision_trees for select using (public.is_editor_plus());
drop policy if exists decision_trees_insert_admin_plus on public.decision_trees;
create policy decision_trees_insert_admin_plus on public.decision_trees for insert with check (public.is_admin_plus());
drop policy if exists decision_trees_update_admin_plus on public.decision_trees;
create policy decision_trees_update_admin_plus on public.decision_trees for update using (public.is_admin_plus()) with check (public.is_admin_plus());
drop policy if exists decision_trees_delete_admin_plus on public.decision_trees;
create policy decision_trees_delete_admin_plus on public.decision_trees for delete using (public.is_admin_plus());

-- Metrics RPCs
create or replace function public.get_admin_dashboard_metrics()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when public.is_admin_plus() then (
    with pending as (
      select count(*)::int as c
      from public.articles
      where lower(coalesce(status,'')) in ('review_pending','in_review','in review')
    ),
    feedback as (
      select count(*)::int as c
      from public.article_feedback
      where lower(coalesce(status,'')) in ('pending','open')
    ),
    zero_search as (
      select count(*)::int as c
      from public.search_logs
      where coalesce(results_count,0)=0
    ),
    expiring as (
      select count(*)::int as c
      from public.articles
      where review_date is not null
        and review_date >= current_date
        and review_date <= current_date + interval '7 day'
    ),
    ai_rate as (
      select case
        when count(*) filter (where is_accepted is not null)=0 then 0::numeric
        else round((count(*) filter (where is_accepted=true)::numeric / count(*) filter (where is_accepted is not null)::numeric) * 100, 2)
      end as p
      from public.ai_interactions
    ),
    searches_today as (
      select count(*)::int as c
      from public.search_logs
      where created_at::date=current_date
    )
    select jsonb_build_object(
      'pending_review', (select c from pending),
      'feedback_items', (select c from feedback),
      'zero_result_searches', (select c from zero_search),
      'expiring_reviews', (select c from expiring),
      'ai_acceptance_rate', (select p from ai_rate),
      'searches_today', (select c from searches_today)
    )
  ) else jsonb_build_object('error','forbidden') end;
$$;

create or replace function public.get_top_bookmarked_articles(limit_n int default 5)
returns table(article_id bigint, title text, bookmarks_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select b.article_id, a.title, count(*)::bigint as bookmarks_count
  from public.bookmarks b
  join public.articles a on a.id=b.article_id
  where public.is_admin_plus()
  group by b.article_id, a.title
  order by count(*) desc, b.article_id desc
  limit greatest(limit_n,1);
$$;

create or replace function public.get_top_users_by_bookmarks(limit_n int default 5)
returns table(user_id uuid, email text, full_name text, bookmarks_count bigint)
language sql
stable
security definer
set search_path = public
as $$
  select b.user_id, p.email, p.full_name, count(*)::bigint as bookmarks_count
  from public.bookmarks b
  left join public.profiles p on p.id=b.user_id
  where public.is_admin_plus()
  group by b.user_id, p.email, p.full_name
  order by count(*) desc, p.email nulls last
  limit greatest(limit_n,1);
$$;

create or replace function public.get_pending_review_queue(limit_n int default 20)
returns table(article_id bigint, article_code text, title text, status text, updated_at timestamptz, review_date date)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.article_code, a.title, a.status, a.updated_at, a.review_date
  from public.articles a
  where public.is_admin_plus()
    and lower(coalesce(a.status,'')) in ('review_pending','in_review','in review','draft')
  order by a.updated_at desc
  limit greatest(limit_n,1);
$$;

create or replace function public.get_zero_result_searches(limit_n int default 20)
returns table(id bigint, query_text text, created_at timestamptz, user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, s.query_text, s.created_at, s.user_id
  from public.search_logs s
  where public.is_admin_plus()
    and coalesce(s.results_count,0)=0
  order by s.created_at desc
  limit greatest(limit_n,1);
$$;

alter publication supabase_realtime add table public.decision_trees;

commit;

