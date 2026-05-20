-- Schedule RBAC outbox dispatch on Supabase (cloud). Run once in SQL Editor.
-- Requires Edge Function: rbac-outbox-dispatch (deployed).

create extension if not exists pg_cron with schema extensions;
create extension if not exists pg_net with schema extensions;

select cron.unschedule(jobid)
from cron.job
where jobname = 'portal_rbac_outbox_dispatch';

select cron.schedule(
  'portal_rbac_outbox_dispatch',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://hyshshedpfuyblfteynz.supabase.co/functions/v1/rbac-outbox-dispatch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  ) as request_id;
  $$
);

-- If current_setting is unavailable, use Dashboard → Edge Functions → rbac-outbox-dispatch → Cron (every 1 min).
