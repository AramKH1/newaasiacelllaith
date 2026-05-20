-- Production alignment: legacy Asiacell shops + real KB domain taxonomy (from kb.html).
-- Safe to re-run.

-- ── Shops: API expects code, name, address ───────────────────────────────────
alter table public.shops
  add column if not exists code text,
  add column if not exists name text,
  add column if not exists address text;

update public.shops
set
  name = coalesce(nullif(trim(name), ''), nullif(trim(shop_name), '')),
  code = coalesce(nullif(trim(code), ''), 'SHOP-' || id::text)
where shop_name is not null or id is not null;

update public.shops
set current_status = case lower(coalesce(current_status, ''))
  when '' then
    case lower(coalesce(status, ''))
      when 'open' then 'online'
      when 'busy' then 'degraded'
      when 'closed' then 'offline'
      else 'online'
    end
  else current_status
end
where current_status is null
   or current_status not in ('online', 'issue', 'maintenance', 'degraded', 'offline');

create unique index if not exists idx_shops_code on public.shops (code) where code is not null;

-- Status logs: legacy column is note; API reads reason
alter table public.shop_status_logs
  add column if not exists reason text;

update public.shop_status_logs
set reason = coalesce(nullif(trim(reason), ''), nullif(trim(note), ''))
where reason is null and note is not null;

-- Link shop managers by manager_name → profiles.full_name / email local-part
update public.shops s
set manager_profile_id = p.id
from public.profiles p
where s.manager_profile_id is null
  and s.manager_name is not null
  and (
    lower(trim(p.full_name)) = lower(trim(s.manager_name))
    or lower(split_part(p.email, '@', 1)) = lower(trim(s.manager_name))
  );

update public.profiles p
set shop_id = s.id
from public.shops s
where p.role = 'shop_manager'
  and p.shop_id is null
  and s.manager_profile_id = p.id;

-- ── KB domains/categories: replace placeholder seeds with production taxonomy ──
delete from public.categories
where domain_id in (
  select id from public.domains where slug in ('billing', 'crm-customer', 'network-noc')
);

delete from public.domains
where slug in ('billing', 'crm-customer', 'network-noc');

insert into public.domains (slug, name, description, is_active)
values
  ('products-services', 'Products & Services', 'Prepaid, postpaid, data, roaming, SIM, VAS, devices', true),
  ('processes-policies', 'Processes & Policies', 'SOP, escalation, compliance, customer rights', true),
  ('technical-support', 'Technical Support', 'Network, device setup, APN, eSIM, coverage', true),
  ('billing-payments', 'Billing & Payments', 'Disputes, invoices, adjustments, tax and fees', true),
  ('campaigns-promotions', 'Campaigns & Promotions', 'Offers, seasonal, B2B, retention', true),
  ('announcements', 'Announcements', 'System alerts, policy updates, maintenance', true),
  ('hr-knowledge', 'HR Knowledge', 'Onboarding, benefits, attendance, training', true)
on conflict (slug) do update
  set name = excluded.name,
      description = excluded.description,
      is_active = true,
      updated_at = now();

insert into public.categories (domain_id, slug, name, is_active)
select d.id, c.slug, c.name, true
from (
  values
    ('products-services', 'prepaid', 'Prepaid'),
    ('products-services', 'postpaid', 'Postpaid'),
    ('products-services', 'data-internet', 'Data / Internet'),
    ('products-services', 'roaming', 'Roaming'),
    ('products-services', 'sim-esim', 'SIM & eSIM'),
    ('products-services', 'vas', 'VAS'),
    ('products-services', 'devices', 'Devices'),
    ('products-services', 'accessories', 'Accessories'),
    ('processes-policies', 'general-process', 'General Process'),
    ('processes-policies', 'escalation', 'Escalation'),
    ('processes-policies', 'compliance', 'Compliance'),
    ('processes-policies', 'sop', 'SOP'),
    ('processes-policies', 'customer-rights', 'Customer Rights'),
    ('technical-support', 'network-issues', 'Network Issues'),
    ('technical-support', 'device-setup', 'Device Setup'),
    ('technical-support', 'apn-settings', 'APN Settings'),
    ('technical-support', 'esim-technical', 'eSIM Technical'),
    ('technical-support', 'coverage', 'Coverage'),
    ('billing-payments', 'disputes', 'Disputes'),
    ('billing-payments', 'credit-notes', 'Credit Notes'),
    ('billing-payments', 'invoices', 'Invoices'),
    ('billing-payments', 'adjustments', 'Adjustments'),
    ('billing-payments', 'tax-fees', 'Tax & Fees'),
    ('campaigns-promotions', 'prepaid-offers', 'Prepaid Offers'),
    ('campaigns-promotions', 'postpaid-offers', 'Postpaid Offers'),
    ('campaigns-promotions', 'seasonal', 'Seasonal'),
    ('campaigns-promotions', 'b2b', 'B2B'),
    ('campaigns-promotions', 'retention', 'Retention'),
    ('announcements', 'system-alerts', 'System Alerts'),
    ('announcements', 'policy-updates', 'Policy Updates'),
    ('announcements', 'maintenance', 'Maintenance'),
    ('announcements', 'product-launch', 'Product Launch'),
    ('hr-knowledge', 'onboarding', 'Onboarding'),
    ('hr-knowledge', 'benefits', 'Benefits'),
    ('hr-knowledge', 'attendance', 'Attendance'),
    ('hr-knowledge', 'training', 'Training'),
    ('hr-knowledge', 'code-of-conduct', 'Code of Conduct')
) as c(domain_slug, slug, name)
join public.domains d on d.slug = c.domain_slug
where not exists (
  select 1
  from public.categories existing
  where existing.domain_id = d.id
    and existing.slug = c.slug
);
