-- Legacy schema bridge: announcements.description → body; notifications.type for API.
-- Safe to re-run.

alter table public.announcements
  add column if not exists body text;

update public.announcements
set body = coalesce(body, description)
where body is null and description is not null;

update public.announcements
set starts_at = coalesce(starts_at, start_at),
    ends_at = coalesce(ends_at, end_at)
where starts_at is null or ends_at is null;

alter table public.notifications
  add column if not exists type text not null default 'system';

alter table public.notifications
  drop constraint if exists notifications_type_chk;

alter table public.notifications
  add constraint notifications_type_chk
  check (type in ('system', 'announcement', 'report', 'article', 'shop', 'security'));
