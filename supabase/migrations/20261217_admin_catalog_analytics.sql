-- DO Music PRO: persistent YouTube catalog + admin settings + analytics
-- Run once in Supabase SQL Editor. This stores YouTube metadata/IDs, NOT audio files.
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
create index if not exists music_catalog_active_idx on public.music_catalog(is_active, is_featured);
alter table public.music_catalog enable row level security;
drop policy if exists "Public can read active catalog" on public.music_catalog;
create policy "Public can read active catalog" on public.music_catalog for select using (is_active = true);
drop policy if exists "Admins manage catalog" on public.music_catalog;
create policy "Admins manage catalog" on public.music_catalog for all to authenticated
using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'))
with check (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'));

create table if not exists public.app_settings (
  setting_key text primary key,
  setting_value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);
alter table public.app_settings enable row level security;
drop policy if exists "Admins manage app settings" on public.app_settings;
create policy "Admins manage app settings" on public.app_settings for all to authenticated
using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'))
with check (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'));

create table if not exists public.analytics_events (
  id bigint generated always as identity primary key,
  event_name text not null,
  youtube_id text,
  user_id uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists analytics_events_created_at_idx on public.analytics_events(created_at desc);
create index if not exists analytics_events_name_idx on public.analytics_events(event_name);
alter table public.analytics_events enable row level security;
drop policy if exists "Signed-in users can record own analytics" on public.analytics_events;
create policy "Signed-in users can record own analytics" on public.analytics_events for insert to authenticated
with check (user_id = auth.uid());
drop policy if exists "Admins read analytics" on public.analytics_events;
create policy "Admins read analytics" on public.analytics_events for select to authenticated
using (exists (select 1 from public.user_roles r where r.user_id = auth.uid() and r.role = 'admin'));
