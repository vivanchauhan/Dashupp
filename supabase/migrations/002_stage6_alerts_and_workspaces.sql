-- Run this in your Supabase SQL Editor to enable Stage 6 alerts, workspaces, and billing metadata.

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.alert_rules (
  user_id uuid primary key references auth.users(id) on delete cascade,
  monthly_budget numeric not null default 50000,
  spend_spike_pct numeric not null default 30,
  min_roas numeric not null default 1.5,
  updated_at timestamptz not null default now()
);

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null default 'starter' check (plan in ('starter', 'pro', 'agency')),
  status text not null default 'active',
  stripe_customer_id text,
  updated_at timestamptz not null default now()
);

alter table public.workspaces enable row level security;
alter table public.alert_rules enable row level security;
alter table public.subscriptions enable row level security;

create policy "Users can manage own workspaces"
  on public.workspaces
  for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Users can manage own alert rules"
  on public.alert_rules
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can view own subscription"
  on public.subscriptions
  for select
  using (auth.uid() = user_id);
