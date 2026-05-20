-- Enable realtime streaming for operational portal data.
-- Run once in Supabase SQL editor.

begin;

alter publication supabase_realtime add table public.shops;
alter publication supabase_realtime add table public.domains;
alter publication supabase_realtime add table public.categories;

commit;
