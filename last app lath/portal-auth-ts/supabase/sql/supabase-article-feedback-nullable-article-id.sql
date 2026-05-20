-- Allow feedback when the portal article code is not yet synced to public.articles (article_id optional).
-- Safe re-run.

alter table public.article_feedback alter column article_id drop not null;
