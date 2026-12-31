-- Run this in your Supabase SQL Editor for Stages 7–10 workspace & outbound alert fields.

alter table public.integrations
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

alter table public.campaign_snapshots
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null;

alter table public.alert_rules
  add column if not exists workspace_id uuid references public.workspaces(id) on delete set null,
  add column if not exists alert_email text,
  add column if not exists slack_webhook_url text;
