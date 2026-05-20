-- Enable realtime streaming for KB catalog changes.
-- Run once on Supabase SQL editor.

begin;

alter publication supabase_realtime add table public.articles;
alter publication supabase_realtime add table public.article_translations;

commit;
