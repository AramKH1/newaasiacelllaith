-- Fix is_admin_plus() to correctly check user role from profiles table
-- This function should return true if the current authenticated user has admin or super_admin role

create or replace function public.is_admin_plus()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('admin', 'super_admin')
  );
$$;

-- Also fix is_editor_plus() if it exists
create or replace function public.is_editor_plus()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('editor', 'admin', 'super_admin')
  );
$$;
