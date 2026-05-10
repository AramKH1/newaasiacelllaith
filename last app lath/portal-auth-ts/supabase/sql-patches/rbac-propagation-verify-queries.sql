-- Read-only checks after an RBAC-affecting change (run in Supabase SQL editor as postgres or service_role).
-- Use to confirm whether SECURITY DEFINER bump fix resolved "stale sync" or if outbox/dispatcher/client is next.

-- 1) permission_version moved for the affected cohort
--    Replace <slug> with app_role text, e.g. 'agent'
-- select id, email, permission_version from public.profiles where role::text = '<slug>' order by permission_version desc limit 25;

-- 2) Per-user realtime outbox rows (should appear shortly after PV changes on profiles)
-- select id, created_at, event_type, processed_at, target_profile_id, payload
-- from public.rbac_outbox
-- where event_type = 'realtime_user_rbac'
-- order by created_at desc
-- limit 30;

-- 3) Backlog stuck? (dispatcher not finishing)
-- select count(*) filter (where processed_at is null) as pending_rows from public.rbac_outbox;

-- 4) Staff-wide roster invalidation rows (matrix edits Coalesce admin_refresh path)
-- select id, created_at, event_type, processed_at, payload
-- from public.rbac_outbox
-- where event_type = 'realtime_staff_roster'
-- order by created_at desc
-- limit 10;

-- 5) Postgres logs / Dashboard: search for literal tag
--     [portal_rbac_pv_bump]
-- Warnings prefixed with [portal_rbac_pv_bump ZERO_ROWS] mean zero-profile UPDATE — pre-fix confirms RLS; post-fix should vanish.

-- Definitive root-cause dichotomy after one portal_role_sets save:
--   A) Logs show profiles_updated >= 1 and ZERO_ROWS absent → bumps work; stale UI ⇒ outbox/dispatcher/realtime/Next layer.
--   B) Logs show ZERO_ROWS with profiles_matching_slug > 0 → still blocked (not definer owners or wrong migration).
--   C) Bumps OK but zero realtime_user_rbac outbox → profiles_rbac_outbox_after_pv trigger or PV not actually changing — inspect profiles BEFORE trigger.
