-- Enable Supabase Realtime for remaining shared platform tables.
-- articles, article_translations, shops, domains, categories already added
-- by supabase-realtime-kb-catalog.sql and supabase-realtime-ops-data.sql.
-- This script adds announcements and apps (idempotent).

DO $$
DECLARE
  _tables text[] := ARRAY['announcements', 'apps'];
  _t text;
BEGIN
  FOREACH _t IN ARRAY _tables LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = _t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', _t);
    END IF;
  END LOOP;
END;
$$;
