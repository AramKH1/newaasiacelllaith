-- RBAC transactional outbox: same-transaction writes for audit + external side-effect queue.
-- Optional propagation observability: apply supabase-rbac-projection-state.sql after this file.
-- Apply after: supabase-rbac-permission-version.sql, supabase-rbac-production-hardening.sql,
--              supabase-audit-hash-chain.sql, supabase-audit-log-hardening.sql
--
-- Post-apply:
--   1) Deploy Edge Function `rbac-outbox-dispatch` and schedule it (e.g. every 1m) with service role.
--   2) Remove app-layer broadcasts / auth ban / audit for profile PATCH (handled here + worker).
--
-- Audit chain: entries written by this migration set metadata.audit_hash_v = 2 and canonical_preimage;
-- verify API must accept v2 (see src/app/api/admin/audit/verify/route.ts).

create extension if not exists pgcrypto with schema extensions;

-- Canonical preimage for tamper-evident chain (verify uses SHA-256 of UTF-8 bytes).
alter table public.audit_logs
  add column if not exists canonical_preimage text;

comment on column public.audit_logs.canonical_preimage is
  'When metadata.audit_hash_v=2, entry_hash = sha256(canonical_preimage).';

-- ── Outbox ───────────────────────────────────────────────────────────────────
create table if not exists public.rbac_outbox (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  event_type text not null,
  target_profile_id uuid references public.profiles (id) on delete set null,
  actor_id uuid,
  payload jsonb not null default '{}'::jsonb,
  attempts int not null default 0,
  max_attempts int not null default 24,
  locked_at timestamptz,
  processed_at timestamptz,
  last_error text
);

create index if not exists idx_rbac_outbox_pending
  on public.rbac_outbox (created_at asc)
  where processed_at is null;

comment on table public.rbac_outbox is
  'At-least-once queue: Realtime + Auth admin side effects. Processed by rbac-outbox-dispatch Edge Function.';

alter table public.rbac_outbox enable row level security;

-- No client access; service_role bypasses RLS for maintenance.
drop policy if exists rbac_outbox_deny_all on public.rbac_outbox;
create policy rbac_outbox_deny_all on public.rbac_outbox for all using (false) with check (false);

revoke all on public.rbac_outbox from public;
revoke all on public.rbac_outbox from authenticated;
grant select, insert, update, delete on public.rbac_outbox to service_role;

-- ── Append audit (v2 preimage) — same transaction as RBAC writes ──────────────
create or replace function public.service_append_audit_v2(
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_old_data jsonb,
  p_new_data jsonb,
  p_metadata jsonb,
  p_ip text,
  p_user_agent text
)
returns void
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_lock constant bigint := 9182736412345678;
  v_seq bigint;
  v_prev_hash text;
  v_created timestamptz := clock_timestamp();
  v_created_iso text;
  v_pre text;
  v_entry text;
  v_ip inet;
  v_meta jsonb := coalesce(p_metadata, '{}'::jsonb) || jsonb_build_object('audit_hash_v', 2);
begin
  perform pg_advisory_xact_lock(v_lock);

  v_seq := nextval('public.audit_logs_chain_seq');

  select al.entry_hash
    into v_prev_hash
    from public.audit_logs al
    where al.chain_seq = v_seq - 1
    limit 1;

  v_created_iso := to_char(v_created at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"');

  begin
    v_ip := nullif(trim(p_ip), '')::inet;
  exception when others then
    v_ip := null;
  end;

  v_pre :=
    'v2' || chr(30)
    || v_seq::text || chr(30)
    || v_created_iso || chr(30)
    || coalesce(p_actor_id::text, '') || chr(30)
    || coalesce(p_action, '') || chr(30)
    || coalesce(p_entity_type, '') || chr(30)
    || coalesce(p_entity_id::text, '') || chr(30)
    || coalesce(p_old_data::text, 'null') || chr(30)
    || coalesce(p_new_data::text, 'null') || chr(30)
    || coalesce(v_meta::text, '{}') || chr(30)
    || coalesce(nullif(trim(p_ip), ''), '') || chr(30)
    || coalesce(p_user_agent, '') || chr(30)
    || coalesce(v_prev_hash, '');

  v_entry := encode(extensions.digest(convert_to(v_pre, 'UTF8'), 'sha256'), 'hex');

  insert into public.audit_logs (
    chain_seq,
    created_at,
    actor_id,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data,
    metadata,
    ip,
    user_agent,
    prev_hash,
    entry_hash,
    canonical_preimage
  )
  values (
    v_seq,
    v_created,
    p_actor_id,
    p_action,
    p_entity_type,
    p_entity_id,
    p_old_data,
    p_new_data,
    v_meta,
    v_ip,
    nullif(trim(p_user_agent), ''),
    v_prev_hash,
    v_entry,
    v_pre
  );
end;
$$;

comment on function public.service_append_audit_v2 is
  'Serialized tamper-evident audit append inside calling transaction (metadata.audit_hash_v = 2).';

revoke all on function public.service_append_audit_v2(uuid, text, text, uuid, jsonb, jsonb, jsonb, text, text)
  from public;

-- ── Outbox claim/finish — service_role only (Edge worker / cron) ────────────
create or replace function public.service_claim_rbac_outbox(p_limit int default 25)
returns setof public.rbac_outbox
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  lim int := greatest(1, least(coalesce(p_limit, 25), 200));
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  return query
  with cte as (
    select o.id
    from public.rbac_outbox o
    where o.processed_at is null
      and o.attempts < o.max_attempts
      and (o.locked_at is null or o.locked_at < now() - interval '3 minutes')
    order by o.created_at asc
    limit lim
    for update skip locked
  )
  update public.rbac_outbox o
  set
    locked_at = now(),
    attempts = o.attempts + 1
  from cte
  where o.id = cte.id
  returning o.*;
end;
$$;

create or replace function public.service_finish_rbac_outbox(
  p_id uuid,
  p_success boolean,
  p_error text default null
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

  update public.rbac_outbox o
  set
    locked_at = null,
    last_error = case when p_success then null else left(coalesce(p_error, 'error'), 4000) end,
    processed_at = case
      when p_success then now()
      when not p_success and o.attempts >= o.max_attempts then now()
      else o.processed_at
    end
  where o.id = p_id;
end;
$$;

revoke all on function public.service_claim_rbac_outbox(int) from public;
revoke all on function public.service_finish_rbac_outbox(uuid, boolean, text) from public;
grant execute on function public.service_claim_rbac_outbox(int) to service_role;
grant execute on function public.service_finish_rbac_outbox(uuid, boolean, text) to service_role;

-- ── Per-profile Realtime refresh when permission_version changes ────────────
create or replace function public.profiles_rbac_outbox_after_pv_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE'
    and new.permission_version is distinct from old.permission_version
  then
    insert into public.rbac_outbox (event_type, target_profile_id, payload)
    values (
      'realtime_user_rbac',
      new.id,
      jsonb_build_object(
        'user_id', new.id::text,
        'permission_version', new.permission_version,
        'broadcast_type',
        case
          when old.role is distinct from new.role then 'role_updated'
          else 'permission_updated'
        end
      )
    );
  end if;
  return new;
end;
$$;

drop trigger if exists profiles_rbac_outbox_after_pv on public.profiles;
create trigger profiles_rbac_outbox_after_pv
after update on public.profiles
for each row
execute function public.profiles_rbac_outbox_after_pv_change();

-- ── Batch staff invalidate (avoid N admin_refresh rows on template edits) ──
create or replace function public.rbac_outbox_staff_from_role_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.rbac_outbox (event_type, payload)
  values ('realtime_staff_roster', jsonb_build_object('source', 'role_permissions'));
  return null;
end;
$$;

create or replace function public.rbac_outbox_staff_from_perm_overrides()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.rbac_outbox (event_type, payload)
  values ('realtime_staff_roster', jsonb_build_object('source', 'profile_permission_overrides'));
  return null;
end;
$$;

create or replace function public.rbac_outbox_staff_from_portal_role_sets()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.rbac_outbox (event_type, payload)
  values ('realtime_staff_roster', jsonb_build_object('source', 'portal_role_sets'));
  return null;
end;
$$;

drop trigger if exists rbac_outbox_staff_stmt_role_permissions on public.role_permissions;
create trigger rbac_outbox_staff_stmt_role_permissions
after insert or update or delete on public.role_permissions
for each statement
execute function public.rbac_outbox_staff_from_role_permissions();

drop trigger if exists rbac_outbox_staff_stmt_perm_overrides on public.profile_permission_overrides;
create trigger rbac_outbox_staff_stmt_perm_overrides
after insert or update or delete on public.profile_permission_overrides
for each statement
execute function public.rbac_outbox_staff_from_perm_overrides();

drop trigger if exists rbac_outbox_staff_stmt_portal_role_sets on public.portal_role_sets;
create trigger rbac_outbox_staff_stmt_portal_role_sets
after insert or update or delete on public.portal_role_sets
for each statement
execute function public.rbac_outbox_staff_from_portal_role_sets();

-- ═══════════════════════════════════════════════════════════════════════════
-- service_profiles_apply_patch — replaces production-hardening definition:
-- transactional profile RBAC + role history + audit v2 + outbox (staff + auth ban +
-- conditional user realtime when permission_version unchanged).
-- ═══════════════════════════════════════════════════════════════════════════
create or replace function public.service_profiles_apply_patch(
  p_profile_id uuid,
  p_actor_id uuid,
  p_patch jsonb,
  p_client_context jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  v_old_role public.app_role;
  v_old_pv bigint;
  v_new_role public.app_role;
  v_new_pv bigint;
  v_changed boolean := false;
  v_snap_old jsonb;
  v_snap_new jsonb;
  v_ctx jsonb := coalesce(p_client_context, '{}'::jsonb);
  ban_active boolean;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'forbidden';
  end if;

  select p.role, p.permission_version,
    jsonb_build_object(
      'id', p.id,
      'role', p.role,
      'is_active', p.is_active,
      'shop_id', p.shop_id,
      'team_scope', p.team_scope
    )
  into v_old_role, v_old_pv, v_snap_old
  from public.profiles p
  where p.id = p_profile_id
  for update;

  if v_old_role is null then
    raise exception 'profile not found';
  end if;

  update public.profiles p
  set
    role = case when p_patch ? 'role' then (p_patch->>'role')::public.app_role else p.role end,
    is_active = case when p_patch ? 'is_active' then (p_patch->>'is_active')::boolean else p.is_active end,
    shop_id = case
      when p_patch ? 'shop_id' and p_patch->'shop_id' = 'null'::jsonb then null
      when p_patch ? 'shop_id' then (p_patch->>'shop_id')::uuid
      else p.shop_id
    end,
    team_scope = case when p_patch ? 'team_scope' then nullif(p_patch->>'team_scope', '') else p.team_scope end,
    full_name = case when p_patch ? 'full_name' then nullif(p_patch->>'full_name', '') else p.full_name end,
    phone = case when p_patch ? 'phone' then nullif(p_patch->>'phone', '') else p.phone end,
    username = case when p_patch ? 'username' then nullif(p_patch->>'username', '') else p.username end,
    manager_profile_id = case
      when p_patch ? 'manager_profile_id' and p_patch->'manager_profile_id' = 'null'::jsonb then null
      when p_patch ? 'manager_profile_id' then (p_patch->>'manager_profile_id')::uuid
      else p.manager_profile_id
    end,
    updated_by = p_actor_id
  where p.id = p_profile_id
  returning p.role, p.permission_version,
    jsonb_build_object(
      'id', p.id,
      'role', p.role,
      'is_active', p.is_active,
      'shop_id', p.shop_id,
      'team_scope', p.team_scope,
      'updated_by', p_actor_id
    )
  into v_new_role, v_new_pv, v_snap_new;

  v_snap_new := v_snap_new || p_patch;

  if v_old_role is distinct from v_new_role then
    v_changed := true;
    insert into public.profile_role_history (
      profile_id,
      old_role,
      new_role,
      reason,
      changed_by
    ) values (
      p_profile_id,
      v_old_role,
      v_new_role,
      coalesce(nullif(p_patch->>'role_change_reason', ''), 'service_profiles_apply_patch'),
      p_actor_id
    );
  end if;

  perform public.service_append_audit_v2(
    p_actor_id,
    'user.update',
    'profile',
    p_profile_id,
    v_snap_old,
    v_snap_new,
    coalesce(v_ctx->'metadata', '{}'::jsonb),
    v_ctx->>'ip',
    v_ctx->>'user_agent'
  );

  insert into public.rbac_outbox (event_type, target_profile_id, actor_id, payload)
  values (
    'realtime_staff_roster',
    null,
    p_actor_id,
    jsonb_build_object('source', 'service_profiles_apply_patch', 'affected_user_id', p_profile_id::text)
  );

  if p_patch ? 'is_active' then
    ban_active := not (p_patch->>'is_active')::boolean;
    insert into public.rbac_outbox (event_type, target_profile_id, actor_id, payload)
    values (
      'auth_ban_sync',
      p_profile_id,
      p_actor_id,
      jsonb_build_object(
        'user_id', p_profile_id::text,
        'ban', ban_active,
        'ban_duration_hours', case when ban_active then 876000 else 0 end
      )
    );
  end if;

  if v_old_pv is not distinct from v_new_pv then
    insert into public.rbac_outbox (event_type, target_profile_id, actor_id, payload)
    values (
      'realtime_user_rbac',
      p_profile_id,
      p_actor_id,
      jsonb_build_object(
        'user_id', p_profile_id::text,
        'permission_version', v_new_pv,
        'broadcast_type', 'user_updated'
      )
    );
  end if;

  return jsonb_build_object(
    'permission_version', coalesce(v_new_pv, 0),
    'role_changed', v_changed,
    'role', v_new_role::text
  );
end;
$$;

comment on function public.service_profiles_apply_patch(uuid, uuid, jsonb, jsonb) is
  'Transactional profile RBAC + role history + audit v2 + rbac_outbox (staff, auth ban, user RT if no pv bump).';

revoke all on function public.service_profiles_apply_patch(uuid, uuid, jsonb, jsonb) from public;
grant execute on function public.service_profiles_apply_patch(uuid, uuid, jsonb, jsonb) to service_role;
