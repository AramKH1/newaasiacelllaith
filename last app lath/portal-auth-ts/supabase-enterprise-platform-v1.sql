-- Enterprise platform extensions (teams, HR fields, extra account types, visibility registry)
-- Apply AFTER: public.app_role enum, public.profiles, supabase-super-admin-rbac.sql,
--             supabase-rbac-permission-version.sql
--
-- Safe re-run: uses IF NOT EXISTS / ON CONFLICT where possible.

-- ═══════════════════════════════════════════════════════════════════════════
-- 1) Extend public.app_role with enterprise slugs (idempotent, no function)
-- ═══════════════════════════════════════════════════════════════════════════
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'app_role' AND e.enumlabel = 'manager'
  ) THEN
    ALTER TYPE public.app_role ADD VALUE 'manager';
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'app_role' AND e.enumlabel = 'team_leader'
  ) THEN
    ALTER TYPE public.app_role ADD VALUE 'team_leader';
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'app_role' AND e.enumlabel = 'employee'
  ) THEN
    ALTER TYPE public.app_role ADD VALUE 'employee';
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'app_role' AND e.enumlabel = 'support'
  ) THEN
    ALTER TYPE public.app_role ADD VALUE 'support';
  END IF;
END $$;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON e.enumtypid = t.oid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public' AND t.typname = 'app_role' AND e.enumlabel = 'moderator'
  ) THEN
    ALTER TYPE public.app_role ADD VALUE 'moderator';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 2) HR / directory fields on profiles
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS department text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS job_title text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS account_notes text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS tags text[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS join_date date;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS employee_id text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS team_type text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_employee_id_unique
  ON public.profiles (employee_id) WHERE employee_id IS NOT NULL AND btrim(employee_id) <> '';

-- ═══════════════════════════════════════════════════════════════════════════
-- 3) Teams
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text,
  manager_profile_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_teams_slug ON public.teams (lower(slug));

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS primary_team_id uuid REFERENCES public.teams (id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.team_members (
  team_id uuid NOT NULL REFERENCES public.teams (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  is_lead boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, profile_id)
);

CREATE INDEX IF NOT EXISTS idx_team_members_profile ON public.team_members (profile_id);

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) Feature visibility rules (metadata — enforce in API + portal via permission keys)
-- ═══════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.feature_visibility_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_key text NOT NULL,
  visibility text NOT NULL DEFAULT 'visible'
    CHECK (visibility IN ('visible', 'hidden', 'readonly', 'editable', 'admin_only')),
  role_slug text,
  team_id uuid REFERENCES public.teams (id) ON DELETE CASCADE,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users (id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS feature_visibility_rules_unique_ctx
  ON public.feature_visibility_rules (
    module_key,
    (COALESCE(role_slug, '*')),
    (COALESCE(team_id::text, '*'))
  );

COMMENT ON TABLE public.feature_visibility_rules IS
  'Declarative visibility; map to permission keys in application / Super Admin matrix.';

-- Optional catalog for UI labels (not used by get_effective_permissions directly)
CREATE TABLE IF NOT EXISTS public.portal_permission_catalog (
  permission_key text PRIMARY KEY,
  label text NOT NULL,
  module_key text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ═══════════════════════════════════════════════════════════════════════════
-- 5) RLS
-- ═══════════════════════════════════════════════════════════════════════════
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_visibility_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_permission_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS teams_select_staff ON public.teams;
CREATE POLICY teams_select_staff ON public.teams FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS teams_write_super ON public.teams;
CREATE POLICY teams_write_super ON public.teams FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS team_members_select_staff ON public.team_members;
CREATE POLICY team_members_select_staff ON public.team_members FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS team_members_write_super ON public.team_members;
CREATE POLICY team_members_write_super ON public.team_members FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS feature_visibility_select_auth ON public.feature_visibility_rules;
CREATE POLICY feature_visibility_select_auth ON public.feature_visibility_rules FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS feature_visibility_write_super ON public.feature_visibility_rules;
CREATE POLICY feature_visibility_write_super ON public.feature_visibility_rules FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS permission_catalog_select_auth ON public.portal_permission_catalog;
CREATE POLICY permission_catalog_select_auth ON public.portal_permission_catalog FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS permission_catalog_write_super ON public.portal_permission_catalog;
CREATE POLICY permission_catalog_write_super ON public.portal_permission_catalog FOR ALL USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- Allow super_admin HR field updates already exist; ensure new columns covered by same policies (column-level policies rare in PG — profiles table policies apply).

-- ═══════════════════════════════════════════════════════════════════════════
-- 6) Bump permission_version on team membership changes
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.team_members_bump_profile_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid;
BEGIN
  IF tg_op = 'DELETE' THEN
    uid := old.profile_id;
  ELSE
    uid := new.profile_id;
  END IF;
  IF uid IS NOT NULL THEN
    PERFORM public._portal_rbac_bump_version_for_profile_id('team_members', tg_op, uid);
  END IF;
  IF tg_op = 'UPDATE' AND old.profile_id IS DISTINCT FROM new.profile_id THEN
    PERFORM public._portal_rbac_bump_version_for_profile_id('team_members', tg_op, old.profile_id);
  END IF;
  RETURN coalesce(new, old);
END;
$$;

DROP TRIGGER IF EXISTS team_members_bump_pv ON public.team_members;
CREATE TRIGGER team_members_bump_pv
AFTER INSERT OR UPDATE OR DELETE ON public.team_members
FOR EACH ROW
EXECUTE PROCEDURE public.team_members_bump_profile_version();

-- ═══════════════════════════════════════════════════════════════════════════
-- 7) profiles bump: team assignment may affect routing / feature rollout
-- ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.profiles_bump_permission_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF tg_op <> 'UPDATE' THEN
    RETURN coalesce(new, old);
  END IF;
  IF old.role IS DISTINCT FROM new.role
     OR old.is_active IS DISTINCT FROM new.is_active
     OR old.shop_id IS DISTINCT FROM new.shop_id
     OR old.team_scope IS DISTINCT FROM new.team_scope
     OR old.primary_team_id IS DISTINCT FROM new.primary_team_id
  THEN
    new.permission_version := coalesce(old.permission_version, 0) + 1;
  END IF;
  RETURN new;
END;
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 8) Seed role_permissions for new roles (baseline — tune in portal_role_sets)
-- ═══════════════════════════════════════════════════════════════════════════
INSERT INTO public.role_permissions (role_slug, permission_key) VALUES
  ('employee',
    'view_dashboard'),('employee','view_articles'),('employee','view_systems'),
    ('employee','view_decision_trees'),('employee','view_bookmarks'),('employee','view_live_ai'),
    ('employee','view_shops'),('employee','btn_article_print'),
  ('support',
    'view_dashboard'),('support','view_articles'),('support','view_systems'),
    ('support','view_decision_trees'),('support','view_bookmarks'),('support','view_live_ai'),
    ('support','view_shops'),('support','btn_article_print'),
  ('moderator',
    'view_dashboard'),('moderator','view_articles'),('moderator','view_systems'),
    ('moderator','view_decision_trees'),('moderator','view_bookmarks'),('moderator','view_live_ai'),
    ('moderator','view_shops'),('moderator','create_article'),('moderator','edit_article'),
    ('moderator','review_article'),('moderator','publish_article'),
    ('moderator','btn_article_add'),('moderator','btn_article_edit'),('moderator','btn_article_export'),
    ('moderator','btn_article_print'),
  ('team_leader',
    'view_dashboard'),('team_leader','view_articles'),('team_leader','view_systems'),
    ('team_leader','view_decision_trees'),('team_leader','view_bookmarks'),('team_leader','view_live_ai'),
    ('team_leader','view_shops'),('team_leader','view_analytics'),('team_leader','create_article'),
    ('team_leader','edit_article'),('team_leader','review_article'),('team_leader','manage_users'),
    ('team_leader','btn_article_add'),('team_leader','btn_article_edit'),('team_leader','btn_article_export'),
    ('team_leader','btn_article_print'),
  ('manager',
    'view_dashboard'),('manager','view_articles'),('manager','view_systems'),('manager','view_decision_trees'),
    ('manager','view_bookmarks'),('manager','view_live_ai'),('manager','view_shops'),('manager','view_analytics'),
    ('manager','view_admin_shell'),('manager','create_article'),('manager','edit_article'),('manager','delete_article'),
    ('manager','publish_article'),('manager','review_article'),('manager','manage_categories'),('manager','manage_apps'),
    ('manager','manage_shops'),('manager','update_shop_status'),('manager','manage_users'),('manager','view_audit_logs'),
    ('manager','manage_settings'),('manager','btn_article_add'),('manager','btn_article_edit'),('manager','btn_article_delete'),
    ('manager','btn_article_export'),('manager','btn_article_print'),('manager','btn_bulk_delete')
ON CONFLICT DO NOTHING;

-- ═══════════════════════════════════════════════════════════════════════════
-- 9) Catalog seed (extend anytime)
-- ═══════════════════════════════════════════════════════════════════════════
INSERT INTO public.portal_permission_catalog (permission_key, label, module_key) VALUES
  ('access_finance', 'Access finance', 'finance'),
  ('access_kb_editor', 'KB editor access', 'kb'),
  ('show_feedback_module', 'Feedback module', 'feedback'),
  ('submit_article_feedback', 'Submit article feedback (agents)', 'feedback'),
  ('view_agent_feedback', 'View agent feedback queue', 'feedback'),
  ('manage_teams', 'Manage teams', 'admin'),
  ('manage_announcements', 'Manage announcements', 'cms')
ON CONFLICT (permission_key) DO NOTHING;
