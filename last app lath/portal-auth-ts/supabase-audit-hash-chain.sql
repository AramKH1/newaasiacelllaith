-- Tamper-evidence hash chain for audit logs

alter table public.audit_logs
  add column if not exists chain_seq bigint,
  add column if not exists prev_hash text,
  add column if not exists entry_hash text;

create sequence if not exists public.audit_logs_chain_seq;

update public.audit_logs
set chain_seq = nextval('public.audit_logs_chain_seq')
where chain_seq is null;

alter table public.audit_logs
  alter column chain_seq set default nextval('public.audit_logs_chain_seq');

create unique index if not exists uq_audit_logs_chain_seq on public.audit_logs(chain_seq);
create index if not exists idx_audit_logs_entry_hash on public.audit_logs(entry_hash);
create index if not exists idx_audit_logs_prev_hash on public.audit_logs(prev_hash);
