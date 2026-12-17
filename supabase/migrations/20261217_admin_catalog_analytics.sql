-- DO Music PRO admin catalog and music settings. YouTube metadata only; no audio extraction.
create table if not exists public.music_catalog (
  id uuid primary key default gen_random_uuid(),
  youtube_id text not null unique,
  title text not null,
  channel_title text,
  channel_id text,
  thumbnail_url text,
  description text,
  published_at timestamptz,
  duration text,
  category text not null default 'Musik',
  is_active boolean not null default true,
  is_featured boolean not null default false,
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists music_catalog_created_at_idx on public.music_catalog(created_at desc);
create index if not exists music_catalog_active_idx on public.music_catalog(is_active,is_featured);
alter table public.music_catalog enable row level security;
drop policy if exists "Public can read active catalog" on public.music_catalog;
create policy "Public can read active catalog" on public.music_catalog for select to anon,authenticated using (is_active=true);
drop policy if exists "Admins manage catalog" on public.music_catalog;
create policy "Admins manage catalog" on public.music_catalog for all to authenticated
using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'))
with check (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'));
grant select on public.music_catalog to anon,authenticated;
grant insert,update,delete on public.music_catalog to authenticated;

create table if not exists public.music_settings (
  setting_key text primary key,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.music_settings enable row level security;
drop policy if exists "Admins manage music settings" on public.music_settings;
create policy "Admins manage music settings" on public.music_settings for all to authenticated
using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'))
with check (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'));
grant select,insert,update,delete on public.music_settings to authenticated;

drop policy if exists "Admins read all play history" on public.play_history;
create policy "Admins read all play history" on public.play_history for select to authenticated
using (exists(select 1 from public.user_roles r where r.user_id=(select auth.uid()) and r.role='admin'));
