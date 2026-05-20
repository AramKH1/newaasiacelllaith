-- RBAC propagation projection layer: visibility-only (authorization remains DB/RPC authoritative).
-- Apply after supabase-rbac-outbox.sql.
--
-- consistency_status semantics:
--   unknown   — no projection row yet (no user-scoped realtime event acked).
--   lagging   — profiles.permission_version > projection watermark OR authority changed awaiting ack chain.
--   synced    — projection watermark catches current profile permission_version (propagation assumed fresh).

create table if not exists public.rbac_projection_state (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  projection_permission_version bigint not null default 0,
  last_processed_event_time timestamptz,
  lagging_since timestamptz,
  consistency_status text not null default 'unknown'
    constraint rbac_projection_status_chk
      check (consistency_status in ('unknown', 'lagging', 'synced')),
  updated_at timestamptz not null default now()
);

comment on column public.rbac_projection_state.lagging_since is
  'Set when authority revision outpaces projection; cleared when synced.';

create index if not exists idx_rbac_projection_status
  on public.rbac_projection_state (consistency_status, updated_at desc);

comment on table public.rbac_projection_state is
  'UI/observability only: tracks how closely Realtime propagation has caught up to profiles.permission_version.';

alter table public.rbac_projection_state enable row level security;

drop policy if exists rbac_projection_select_self on public.rbac_projection_state;
create policy rbac_projection_select_self
  on public.rbac_projection_state
  for select
  using (auth.uid() = user_id);

drop policy if exists rbac_projection_no_client_writes on public.rbac_projection_state;
create policy rbac_projection_no_client_writes
  on public.rbac_projection_state
  for all
  using (false)
  with check (false);

grant select on public.rbac_projection_state to authenticated;
revoke insert, update, delete on public.rbac_projection_state from authenticated;

-- When authority version moves, propagation is necessarily behind until the dispatcher acks.
create or replace function public.profiles_rbac_projection_on_pv_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.permission_version is distinct from old.permission_version
  then
    insert into public.rbac_projection_state (
      user_id,
      consistency_status,
      lagging_since,
      updated_at
    )
    values (
      new.id,
      'lagging',
      now(),
      now()
    )
    on conflict (user_id) do update
      set consistency_status = 'lagging',
          lagging_since = now(),
          updated_at = now();
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_rbac_projection_on_pv_change on public.profiles;
create trigger profiles_rbac_projection_on_pv_change
after update on public.profiles
for each row
execute function public.profiles_rbac_projection_on_pv_change();

-- ── Dispatcher ack (successful realtime_user_rbac) ──────────────────────────
create or replace function public.service_rbac_projection_ack(
  p_user_id uuid,
  p_event_permission_version bigint,
  p_processed_at timestamptz default now()
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_prof_pv bigint;
  v_new_proj_pv bigint;
  v_status text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  select coalesce(p.permission_version, 0)
    into v_prof_pv
  from public.profiles p
  where p.id = p_user_id;

  if not found then
    raise exception 'profile not found';
  end if;

  insert into public.rbac_projection_state (
    user_id,
    projection_permission_version,
    last_processed_event_time,
    updated_at,
    lagging_since,
    consistency_status
  )
  values (
    p_user_id,
    p_event_permission_version,
    p_processed_at,
    p_processed_at,
    case when v_prof_pv <= p_event_permission_version then null else now() end,
    case when v_prof_pv <= p_event_permission_version then 'synced' else 'lagging' end
  )
  on conflict (user_id) do update
    set projection_permission_version = greatest(
      public.rbac_projection_state.projection_permission_version,
      excluded.projection_permission_version
    ),
    last_processed_event_time = greatest(
      coalesce(public.rbac_projection_state.last_processed_event_time, '-infinity'::timestamptz),
      excluded.last_processed_event_time
    ),
    updated_at = now();

  select r.projection_permission_version
    into v_new_proj_pv
  from public.rbac_projection_state r
  where r.user_id = p_user_id;

  if v_prof_pv <= v_new_proj_pv then
    v_status := 'synced';
    update public.rbac_projection_state r
      set consistency_status = 'synced',
          lagging_since = null,
          updated_at = now()
    where r.user_id = p_user_id;
  else
    v_status := 'lagging';
    update public.rbac_projection_state r
      set consistency_status = 'lagging',
          lagging_since = coalesce(r.lagging_since, now()),
          updated_at = now()
    where r.user_id = p_user_id;
  end if;

  return jsonb_build_object(
    'user_id', p_user_id::text,
    'profile_permission_version', v_prof_pv,
    'projection_permission_version', v_new_proj_pv,
    'consistency_status', v_status
  );
end;
$$;

comment on function public.service_rbac_projection_ack(uuid, bigint, timestamptz) is
  'Called by rbac-outbox Edge worker after realtime_user_rbac dispatch; never used for authorization.';

revoke all on function public.service_rbac_projection_ack(uuid, bigint, timestamptz) from public;
grant execute on function public.service_rbac_projection_ack(uuid, bigint, timestamptz) to service_role;

create or replace function public.service_rbac_projection_touch_processed(
  p_user_id uuid,
  p_processed_at timestamptz default now()
)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_prof_pv bigint;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  select coalesce(p.permission_version, 0) into v_prof_pv
  from public.profiles p where p.id = p_user_id;

  if not found then
    return;
  end if;

  insert into public.rbac_projection_state (
    user_id,
    projection_permission_version,
    last_processed_event_time,
    consistency_status,
    updated_at
  )
  values (
    p_user_id,
    0,
    p_processed_at,
    'unknown',
    now()
  )
  on conflict (user_id) do nothing;

  update public.rbac_projection_state r
  set
    last_processed_event_time = greatest(
      coalesce(r.last_processed_event_time, '-infinity'::timestamptz),
      p_processed_at
    ),
    consistency_status = case
      when coalesce(r.projection_permission_version, 0) >= v_prof_pv then 'synced'
      else 'lagging'
    end,
    lagging_since = case
      when coalesce(r.projection_permission_version, 0) >= v_prof_pv then null
      else coalesce(r.lagging_since, p_processed_at)
    end,
    updated_at = now()
  where r.user_id = p_user_id;
end;
$$;

comment on function public.service_rbac_projection_touch_processed(uuid, timestamptz) is
  'Non-pv propagation events (e.g. auth_ban_sync): refresh last_processed_event_time without raising projection watermark.';

revoke all on function public.service_rbac_projection_touch_processed(uuid, timestamptz) from public;
grant execute on function public.service_rbac_projection_touch_processed(uuid, timestamptz) to service_role;

-- ── Admin / monitoring snapshot (service_role) ──────────────────────────────
create or replace function public.service_rbac_projection_health_snap()
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_pending bigint;
  v_failed bigint;
  v_oldest_pending_sec numeric;
  v_stale_pending bigint;
  v_lagging bigint;
  v_unknown bigint;
  v_max_lagging_sec numeric;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  select count(*) into v_pending
  from public.rbac_outbox o
  where o.processed_at is null;

  select count(*) into v_failed
  from public.rbac_outbox o
  where o.processed_at is not null
    and o.last_error is not null;

  select coalesce(
           max(extract(epoch from now() - o.created_at)), 0
         )
    into v_oldest_pending_sec
  from public.rbac_outbox o
  where o.processed_at is null;

  select count(*) into v_stale_pending
  from public.rbac_outbox o
  where o.processed_at is null
    and o.created_at < now() - interval '5 minutes';

  select count(*) into v_lagging
  from public.rbac_projection_state r
  join public.profiles p on p.id = r.user_id
  where coalesce(r.projection_permission_version, 0) < coalesce(p.permission_version, 0)
    or r.consistency_status = 'lagging';

  select count(*) into v_unknown
  from public.rbac_projection_state r
  where r.consistency_status = 'unknown';

  select coalesce(
           max(extract(epoch from now() - r.lagging_since)), 0
         )
    into v_max_lagging_sec
  from public.rbac_projection_state r
  where r.lagging_since is not null
    and r.consistency_status = 'lagging';

  return jsonb_build_object(
    'generated_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'outbox_pending_rows', coalesce(v_pending, 0),
    'outbox_failed_rows_processed_with_error', coalesce(v_failed, 0),
    'outbox_max_pending_age_seconds', round(coalesce(v_oldest_pending_sec, 0)::numeric, 3),
    'outbox_pending_rows_older_than_5m', coalesce(v_stale_pending, 0),
    'projection_rows_lagging_or_behind_pv', coalesce(v_lagging, 0),
    'projection_rows_status_unknown', coalesce(v_unknown, 0),
    'projection_max_lagging_since_seconds', round(coalesce(v_max_lagging_sec, 0)::numeric, 3)
  );
end;
$$;

revoke all on function public.service_rbac_projection_health_snap() from public;
grant execute on function public.service_rbac_projection_health_snap() to service_role;
