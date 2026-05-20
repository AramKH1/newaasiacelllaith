-- Audit log hardening (server-side, searchable/filterable, tamper-resistant)

alter table public.audit_logs
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists ip inet,
  add column if not exists user_agent text;

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id, created_at desc);
create index if not exists idx_audit_logs_action on public.audit_logs(action, created_at desc);
create index if not exists idx_audit_logs_actor on public.audit_logs(actor_id, created_at desc);
create index if not exists idx_audit_logs_metadata_gin on public.audit_logs using gin(metadata);

alter table public.audit_logs enable row level security;

drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin
on public.audit_logs
for select
using (public.is_admin_plus());

drop policy if exists audit_logs_insert_server on public.audit_logs;
create policy audit_logs_insert_server
on public.audit_logs
for insert
with check (auth.uid() is not null);

drop policy if exists audit_logs_update_super_admin on public.audit_logs;
create policy audit_logs_update_super_admin
on public.audit_logs
for update
using (public.is_super_admin())
with check (public.is_super_admin());

drop policy if exists audit_logs_delete_super_admin on public.audit_logs;
create policy audit_logs_delete_super_admin
on public.audit_logs
for delete
using (public.is_super_admin());
-- Audit log hardening (server-side, searchable/filterable, tamper-resistant)

alter table public.audit_logs
  add column if not exists old_data jsonb,
  add column if not exists new_data jsonb,
  add column if not exists metadata jsonb not null default '{}'::jsonb,
  add column if not exists ip inet,
  add column if not exists user_agent text;

create index if not exists idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity_type, entity_id, created_at desc);
create index if not exists idx_audit_logs_action on public.audit_logs(action, created_at desc);
create index if not exists idx_audit_logs_actor on public.audit_logs(actor_id, created_at desc);
create index if not exists idx_audit_logs_metadata_gin on public.audit_logs using gin(metadata);

alter table public.audit_logs enable row level security;

drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin
on public.audit_logs
for select
using (public.is_admin_plus());

drop policy if exists audit_logs_insert_server on public.audit_logs;
create policy audit_logs_insert_server
on public.audit_logs
for insert
with check (auth.uid() is not null);

drop policy if exists audit_logs_update_super_admin on public.audit_logs;
create policy audit_logs_update_super_admin
on public.audit_logs
for update
using (public.is_super_admin())
with check (public.is_super_admin());

drop policy if exists audit_logs_delete_super_admin on public.audit_logs;
create policy audit_logs_delete_super_admin
on public.audit_logs
for delete
using (public.is_super_admin());
