-- Agent feedback → staff visibility (editor + admin paths)
-- Apply after: article_feedback table + public.is_admin_plus() / public.is_editor_plus() helpers exist.
-- Safe re-run.

begin;

insert into public.portal_permission_catalog (permission_key, label, module_key) values
  ('submit_article_feedback', 'Submit article feedback (agents)', 'feedback'),
  ('view_agent_feedback', 'View agent feedback queue', 'feedback')
on conflict (permission_key) do nothing;

insert into public.role_permissions (role_slug, permission_key) values
  ('agent', 'submit_article_feedback'),
  ('editor', 'view_agent_feedback'),
  ('admin', 'view_agent_feedback'),
  ('super_admin', 'view_agent_feedback')
on conflict do nothing;

-- Editors (and admins via is_editor_plus) can read the queue; agents insert remains unchanged.
drop policy if exists article_feedback_select_admin on public.article_feedback;
drop policy if exists article_feedback_select_staff on public.article_feedback;
create policy article_feedback_select_staff on public.article_feedback
  for select using (public.is_admin_plus() or public.is_editor_plus());

commit;
