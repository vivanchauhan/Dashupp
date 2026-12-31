-- Run this in your Supabase SQL Editor to allow caching 90d and max (All Time) ranges.

alter table public.campaign_snapshots
  drop constraint if exists campaign_snapshots_date_range_check;

alter table public.campaign_snapshots
  add constraint campaign_snapshots_date_range_check
  check (date_range in ('7d', '30d', '90d', 'max'));
