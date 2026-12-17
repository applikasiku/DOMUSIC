-- Allow verified admins to view complete aggregate sources for the admin dashboard.
drop policy if exists "Admins read all profiles" on public.profiles;
create policy "Admins read all profiles" on public.profiles for select to authenticated
using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'));
drop policy if exists "Admins read all playlists" on public.playlists;
create policy "Admins read all playlists" on public.playlists for select to authenticated
using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'));
drop policy if exists "Admins read all favorites" on public.favorites;
create policy "Admins read all favorites" on public.favorites for select to authenticated
using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'));
