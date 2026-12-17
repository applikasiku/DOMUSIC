-- Move admin authorization helper out of the exposed public schema.
create schema if not exists private;

create or replace function private.is_do_music_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.user_roles r
    where r.user_id = (select auth.uid())
      and r.role = 'admin'
  );
$function$;

grant usage on schema private to authenticated;
grant execute on function private.is_do_music_admin() to authenticated;

drop policy if exists "Admins read admin logs" on public.admin_logs;
drop policy if exists "admin_logs_admin_read" on public.admin_logs;
create policy "admin_logs_admin_read" on public.admin_logs
for select to authenticated using ((select private.is_do_music_admin()));

drop policy if exists "admin_logs_admin_insert" on public.admin_logs;
create policy "admin_logs_admin_insert" on public.admin_logs
for insert to authenticated
with check (
  (select private.is_do_music_admin())
  and (admin_user_id is null or admin_user_id = (select auth.uid()))
);

drop policy if exists "ads_campaigns_admin_all" on public.ads_campaigns;
create policy "ads_campaigns_admin_all" on public.ads_campaigns
for all to authenticated
using ((select private.is_do_music_admin()))
with check ((select private.is_do_music_admin()));

drop policy if exists "ads_slots_admin_all" on public.ads_slots;
create policy "ads_slots_admin_all" on public.ads_slots
for all to authenticated
using ((select private.is_do_music_admin()))
with check ((select private.is_do_music_admin()));

drop policy if exists "site_settings_admin_all" on public.site_settings;
create policy "site_settings_admin_all" on public.site_settings
for all to authenticated
using ((select private.is_do_music_admin()))
with check ((select private.is_do_music_admin()));

drop policy if exists "Admins read all user roles" on public.user_roles;
create policy "Admins read all user roles" on public.user_roles
for select to authenticated
using ((select private.is_do_music_admin()));

revoke all on function public.is_do_music_admin() from public, anon, authenticated;
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
