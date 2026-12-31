-- Run this in your Supabase SQL Editor to enable white-label shareable client report links.

create table if not exists public.shared_reports (
  id uuid primary key default gen_random_uuid(),
  token text unique not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  agency_name text,
  platform text not null default 'all' check (platform in ('facebook', 'google', 'all')),
  date_range text not null default '30d' check (date_range in ('7d', '30d', '90d', 'max')),
  currency text not null default 'INR',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.shared_reports enable row level security;

create policy "Users can manage own shared reports"
  on public.shared_reports
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
