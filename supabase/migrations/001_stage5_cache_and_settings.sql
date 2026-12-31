-- Run this in your Supabase SQL Editor to enable Stage 5 caching & user settings.

create table if not exists public.campaign_snapshots (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('facebook', 'google')),
  date_range text not null check (date_range in ('7d', '30d')),
  payload jsonb not null,
  synced_at timestamptz not null default now(),
  primary key (user_id, provider, date_range)
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  updated_at timestamptz not null default now()
);

alter table public.campaign_snapshots enable row level security;
alter table public.user_settings enable row level security;

create policy "Users can manage own snapshots"
  on public.campaign_snapshots
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own settings"
  on public.user_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
