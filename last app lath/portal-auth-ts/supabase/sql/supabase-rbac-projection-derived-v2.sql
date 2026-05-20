-- RBAC projection v2: derivable consistency (healthy | lagging | stuck).
--
-- Model:
--   * ack_permission_version     — fast path from dispatcher (optional optimization telemetry).
--   * derived_permission_version — pure function of profiles + rbac_outbox (+ authority timestamps).
--   * effective_permission_version — deterministic projection (equal to derived in v2.1).
--   * service_rbac_projection_derive_live — read path (no stale table trust required).
--   * service_rbac_projection_rebuild()   — batch materialize; run on schedule / after incidents.
--
-- Recomputation strategy:
--   1) Normal: triggers + ACK/Touch call internal_rbac_projection_materialize_row.
--   2) Worker outage / drift: pg_cron or manual `SELECT service_rbac_projection_rebuild();`
--   3) Forensics (optional): extend rebuild to join audit_logs on entity_id = user_id.
--
-- Apply after: supabase-rbac-projection-state.sql

-- ── Authority clock on profiles ──────────────────────────────────────────────
alter table public.profiles
  add column if not exists rbac_authority_revision_at timestamptz;

comment on column public.profiles.rbac_authority_revision_at is
  'Approximate authority change instant for permission_version; observability lag anchor only.';

create or replace function public.profiles_set_rbac_authority_revision()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
     and new.permission_version is distinct from old.permission_version
  then
    new.rbac_authority_revision_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_set_rbac_authority_revision on public.profiles;
create trigger profiles_set_rbac_authority_revision
before update on public.profiles
for each row
execute function public.profiles_set_rbac_authority_revision();

-- ── New projection columns ───────────────────────────────────────────────────
alter table public.rbac_projection_state
  add column if not exists ack_permission_version bigint default 0 not null;

alter table public.rbac_projection_state
  add column if not exists derived_permission_version bigint default 0 not null;

alter table public.rbac_projection_state
  add column if not exists effective_permission_version bigint default 0 not null;

alter table public.rbac_projection_state
  add column if not exists derived_lag_ms bigint;

alter table public.rbac_projection_state
  add column if not exists computation_note text;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'rbac_projection_state'
      and column_name = 'projection_permission_version'
  ) then
    update public.rbac_projection_state r
    set
      ack_permission_version = coalesce(r.projection_permission_version, 0),
      derived_permission_version = coalesce(r.projection_permission_version, 0),
      effective_permission_version = coalesce(r.projection_permission_version, 0)
    where true;
    alter table public.rbac_projection_state drop column projection_permission_version;
  end if;
end $$;

update public.rbac_projection_state r
set effective_permission_version = greatest(r.ack_permission_version, r.derived_permission_version)
where r.effective_permission_version < greatest(r.ack_permission_version, r.derived_permission_version);

alter table public.rbac_projection_state
  drop constraint if exists rbac_projection_status_chk;

alter table public.rbac_projection_state
  drop constraint if exists rbac_projection_status_chk_v2;

update public.rbac_projection_state
set consistency_status = 'healthy'
where consistency_status in ('synced', 'unknown');

update public.rbac_projection_state
set consistency_status = 'lagging'
where consistency_status not in ('healthy', 'lagging', 'stuck');

alter table public.rbac_projection_state
  add constraint rbac_projection_status_chk_v2
  check (consistency_status in ('healthy', 'lagging', 'stuck'));

comment on column public.rbac_projection_state.ack_permission_version is 'Dispatcher ACK (optimization).';

comment on column public.rbac_projection_state.derived_permission_version is 'Rebuilt from profiles + outbox.';

comment on column public.rbac_projection_state.effective_permission_version is
  'Deterministic projection watermark used by UI/monitoring; sourced by queue boundary rule.';

-- ── Outbox aggregates for one user ──────────────────────────────────────────
create or replace function public.internal_user_outbox_aggregate(p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with filt as (
    select o.*
    from public.rbac_outbox o
    where o.processed_at is null
      and (
        o.target_profile_id = p_uid
        or (
          o.event_type = 'realtime_user_rbac'
          and coalesce(o.payload ->> 'user_id', '') = p_uid::text
        )
        or (
          o.event_type = 'auth_ban_sync'
          and coalesce(o.payload ->> 'user_id', '') = p_uid::text
        )
      )
  ),
  done as (
    select
      max((o.payload ->> 'permission_version')::bigint) filter (where o.event_type = 'realtime_user_rbac') as done_max_pv,
      max(o.processed_at) as last_dispatch_any
    from public.rbac_outbox o
    where o.processed_at is not null
      and (
        o.target_profile_id = p_uid
        or (
          o.event_type = 'realtime_user_rbac'
          and coalesce(o.payload ->> 'user_id', '') = p_uid::text
        )
        or (
          o.event_type = 'auth_ban_sync'
          and coalesce(o.payload ->> 'user_id', '') = p_uid::text
        )
      )
  )
  select jsonb_build_object(
    'pending_count', coalesce((select count(*)::bigint from filt), 0),
    'pending_oldest', (select min(created_at) from filt),
    'done_max_pv', coalesce((select done_max_pv from done), 0),
    'last_dispatch_from_outbox', (select last_dispatch_any from done)
  );
$$;

revoke all on function public.internal_user_outbox_aggregate(uuid) from public;

create or replace function public.internal_rbac_derive_projection_row(p_uid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_prof_pv bigint;
  v_auth_ts timestamptz;
  v_agg jsonb;
  v_ack bigint := 0;
  v_lp_row timestamptz;
  v_done_max bigint := 0;
  v_pending bigint := 0;
  v_po timestamptz;
  v_lp_out timestamptz;
  v_derived bigint;
  v_eff bigint;
  v_lag_anchor timestamptz;
  v_lag_ms bigint;
  v_status text := 'healthy';
  v_pending_age double precision := 0;
begin
  select coalesce(p.permission_version, 0), p.rbac_authority_revision_at
    into v_prof_pv, v_auth_ts
  from public.profiles p where p.id = p_uid;

  if not found then
    return null;
  end if;

  select coalesce(r.ack_permission_version, 0), r.last_processed_event_time
    into v_ack, v_lp_row
  from public.rbac_projection_state r
  where r.user_id = p_uid;

  v_agg := public.internal_user_outbox_aggregate(p_uid);
  v_pending := coalesce((v_agg ->> 'pending_count')::bigint, 0);
  v_po := nullif((v_agg ->> 'pending_oldest')::text, '')::timestamptz;
  v_done_max := coalesce((v_agg ->> 'done_max_pv')::bigint, 0);
  v_lp_out := nullif((v_agg ->> 'last_dispatch_from_outbox')::text, '')::timestamptz;

  -- Deterministic source selection (single source per evaluation tick):
  -- queue has pending rows => outbox ledger source
  -- queue empty            => authoritative profile source
  if v_pending > 0 then
    v_derived := least(v_prof_pv, greatest(v_done_max, 0));
  else
    v_derived := v_prof_pv;
  end if;

  -- In v2.1 effective projection intentionally equals derived source.
  v_eff := v_derived;

  v_lag_anchor := greatest(
    coalesce(v_auth_ts, '-infinity'::timestamptz),
    coalesce(v_lp_row, '-infinity'::timestamptz),
    coalesce(v_lp_out, '-infinity'::timestamptz)
  );

  if v_lag_anchor <> '-infinity'::timestamptz then
    v_lag_ms := (extract(epoch from (clock_timestamp() - v_lag_anchor)) * 1000)::bigint;
  else
    v_lag_ms := null;
  end if;

  if v_pending > 0 and v_po is not null then
    v_pending_age := extract(epoch from (clock_timestamp() - v_po));
  end if;

  if v_pending > 0 then
    if v_pending_age > 900 then
      v_status := 'stuck';
    else
      v_status := 'lagging';
    end if;
  else
    v_status := 'healthy';
  end if;

  return jsonb_build_object(
    'user_id', p_uid::text,
    'profile_permission_version', v_prof_pv,
    'authority_revision_at', case when v_auth_ts is null then 'null'::jsonb else to_jsonb(v_auth_ts::text) end,
    'ack_permission_version', v_ack,
    'derived_permission_version', v_derived,
    'effective_permission_version', v_eff,
    'pending_outbox_for_user', v_pending,
    'pending_outbox_age_seconds', round(v_pending_age::numeric, 3),
    'derived_lag_ms', v_lag_ms,
    'consistency_status', v_status,
    'last_dispatch_from_outbox', case when v_lp_out is null then 'null'::jsonb else to_jsonb(v_lp_out::text) end
  );
end;
$$;

revoke all on function public.internal_rbac_derive_projection_row(uuid) from public;

create or replace function public.service_rbac_projection_derive_live(p_target uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from p_target
  then
    raise exception 'forbidden';
  end if;

  return public.internal_rbac_derive_projection_row(p_target);
end;
$$;

revoke all on function public.service_rbac_projection_derive_live(uuid) from public;
grant execute on function public.service_rbac_projection_derive_live(uuid) to authenticated;
grant execute on function public.service_rbac_projection_derive_live(uuid) to service_role;

-- Persist derived columns (callable from triggers; no JWT checks)
create or replace function public.internal_rbac_projection_materialize_row(p_uid uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  j jsonb;
  v_der bigint;
  v_dm bigint;
begin
  j := public.internal_rbac_derive_projection_row(p_uid);
  if j is null then
    return;
  end if;

  v_der := coalesce((j ->> 'derived_permission_version')::bigint, 0);
  v_dm := coalesce(nullif(trim(j ->> 'derived_lag_ms'), '')::bigint, null);

  insert into public.rbac_projection_state as r (
    user_id,
    ack_permission_version,
    derived_permission_version,
    effective_permission_version,
    lagging_since,
    consistency_status,
    derived_lag_ms,
    computation_note,
    updated_at
  )
  values (
    p_uid,
    coalesce((j ->> 'ack_permission_version')::bigint, 0),
    v_der,
    greatest(coalesce((j ->> 'ack_permission_version')::bigint, 0), v_der),
    case (j ->> 'consistency_status') when 'healthy' then null else clock_timestamp() end,
    (j ->> 'consistency_status'),
    v_dm,
    left(
      concat(
        'pending=',
        (j ->> 'pending_outbox_for_user'),
        ' eff=',
        (j ->> 'effective_permission_version')
      ),
      2000
    ),
    clock_timestamp()
  )
  on conflict (user_id) do update
    set derived_permission_version = excluded.derived_permission_version,
        effective_permission_version = excluded.derived_permission_version,
        consistency_status = excluded.consistency_status,
        derived_lag_ms = excluded.derived_lag_ms,
        computation_note = excluded.computation_note,
        updated_at = excluded.updated_at,
        lagging_since = case
          when excluded.consistency_status = 'healthy' then null
          else coalesce(r.lagging_since, clock_timestamp())
        end,
        ack_permission_version = r.ack_permission_version,
        last_processed_event_time = r.last_processed_event_time;
end;
$$;

revoke all on function public.internal_rbac_projection_materialize_row(uuid) from public;

create or replace function public.service_rbac_projection_materialize(p_uid uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_eff bigint;
begin
  if auth.role() is distinct from 'service_role'
     and auth.uid() is distinct from p_uid
  then
    raise exception 'forbidden';
  end if;

  perform public.internal_rbac_projection_materialize_row(p_uid);
  select r.effective_permission_version into v_eff from public.rbac_projection_state r where r.user_id = p_uid;
  return coalesce(public.internal_rbac_derive_projection_row(p_uid), '{}'::jsonb)
    || jsonb_build_object('materialized_effective', coalesce(v_eff, 0));
end;
$$;

revoke all on function public.service_rbac_projection_materialize(uuid) from public;
grant execute on function public.service_rbac_projection_materialize(uuid) to service_role;

create or replace function public.service_rbac_projection_rebuild(p_user_id uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_cnt int := 0;
  rec record;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  if p_user_id is not null then
    perform public.internal_rbac_projection_materialize_row(p_user_id);
    v_cnt := 1;
  else
    for rec in select p.id as uid from public.profiles p loop
      perform public.internal_rbac_projection_materialize_row(rec.uid);
      v_cnt := v_cnt + 1;
    end loop;
  end if;

  return jsonb_build_object('materialized_rows', v_cnt);
end;
$$;

comment on function public.service_rbac_projection_rebuild(uuid) is
  'Rebuild projection rows from profiles + rbac_outbox (deterministic source rule); omit arg (NULL) for all profiles.';

revoke all on function public.service_rbac_projection_rebuild(uuid) from public;
grant execute on function public.service_rbac_projection_rebuild(uuid) to service_role;

-- ── Replace ACK / TOUCH to maintain ACK column + call materialize ────────────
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
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'profile not found';
  end if;

  insert into public.rbac_projection_state (
    user_id,
    ack_permission_version,
    last_processed_event_time
  )
  values (
    p_user_id,
    p_event_permission_version,
    p_processed_at
  )
  on conflict (user_id) do update
    set ack_permission_version = greatest(
      public.rbac_projection_state.ack_permission_version,
      excluded.ack_permission_version
    ),
    last_processed_event_time = greatest(
      coalesce(public.rbac_projection_state.last_processed_event_time, '-infinity'::timestamptz),
      excluded.last_processed_event_time
    ),
    updated_at = now();

  perform public.internal_rbac_projection_materialize_row(p_user_id);
  return coalesce(public.internal_rbac_derive_projection_row(p_user_id), '{}'::jsonb);
end;
$$;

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
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  insert into public.rbac_projection_state (
    user_id,
    last_processed_event_time
  )
  values (
    p_user_id,
    p_processed_at
  )
  on conflict (user_id) do nothing;

  update public.rbac_projection_state r
  set last_processed_event_time = greatest(
        coalesce(r.last_processed_event_time, '-infinity'::timestamptz),
        p_processed_at
      ),
      updated_at = now()
  where r.user_id = p_user_id;

  perform public.internal_rbac_projection_materialize_row(p_user_id);
end;
$$;

-- Profile PV trigger: mark row + materialize (service_role internal — use security definer function)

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
    perform public.internal_rbac_projection_materialize_row(new.id);
  end if;
  return new;
end;
$$;

-- Health snap uses effective + new statuses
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
  v_stuck bigint;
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

  select coalesce(max(extract(epoch from now() - o.created_at)), 0)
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
  where r.consistency_status = 'lagging'
     or coalesce(r.effective_permission_version, 0) < coalesce(p.permission_version, 0);

  select count(*) into v_stuck from public.rbac_projection_state where consistency_status = 'stuck';

  select count(*) into v_unknown from public.rbac_projection_state where consistency_status not in ('healthy', 'lagging', 'stuck');

  select coalesce(max(extract(epoch from now() - r.lagging_since)), 0)
    into v_max_lagging_sec
  from public.rbac_projection_state r
  where r.lagging_since is not null
    and r.consistency_status in ('lagging', 'stuck');

  return jsonb_build_object(
    'generated_at', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'outbox_pending_rows', coalesce(v_pending, 0),
    'outbox_failed_rows_processed_with_error', coalesce(v_failed, 0),
    'outbox_max_pending_age_seconds', round(coalesce(v_oldest_pending_sec, 0)::numeric, 3),
    'outbox_pending_rows_older_than_5m', coalesce(v_stale_pending, 0),
    'projection_rows_status_lagging', coalesce(v_lagging, 0),
    'projection_rows_status_stuck', coalesce(v_stuck, 0),
    'projection_invalid_status_placeholder', coalesce(v_unknown, 0),
    'projection_max_lagging_since_seconds', round(coalesce(v_max_lagging_sec, 0)::numeric, 3)
  );
end;
$$;
