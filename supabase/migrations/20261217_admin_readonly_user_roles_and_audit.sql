-- Read-only access for verified admins to user roles and administrative audit events.
-- Role changes remain intentionally restricted to trusted database operators.
drop policy if exists "Admins read all user roles" on public.user_roles;
create policy "Admins read all user roles"
on public.user_roles for select to authenticated
using ((select public.is_do_music_admin()));

drop policy if exists "Admins read admin logs" on public.admin_logs;
create policy "Admins read admin logs"
on public.admin_logs for select to authenticated
using ((select public.is_do_music_admin()));

grant select on public.user_roles, public.admin_logs to authenticated;
