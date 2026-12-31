"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { DEFAULT_ALERT_RULES } from "@/lib/alerts";

const CURRENCIES = [
  { code: "INR", label: "INR (₹)" },
  { code: "USD", label: "USD ($)" },
  { code: "EUR", label: "EUR (€)" },
  { code: "GBP", label: "GBP (£)" },
];

const TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/London",
];

type Workspace = {
  id: string;
  name: string;
};

export default function SettingsContent() {
  const [email, setEmail] = useState<string>("");
  const [currency, setCurrency] = useState("INR");
  const [timezone, setTimezone] = useState("Asia/Kolkata");

  const [monthlyBudget, setMonthlyBudget] = useState(
    DEFAULT_ALERT_RULES.monthlyBudget,
  );
  const [spendSpikePct, setSpendSpikePct] = useState(
    DEFAULT_ALERT_RULES.spendSpikePct,
  );
  const [minRoas, setMinRoas] = useState(DEFAULT_ALERT_RULES.minRoas);
  const [alertEmail, setAlertEmail] = useState("");
  const [slackWebhookUrl, setSlackWebhookUrl] = useState("");

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [newWorkspaceName, setNewWorkspaceName] = useState("");
  const [activeWorkspaceId, setActiveWorkspaceId] = useState("");

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadSettings = async () => {
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (!user) return;

      setEmail(user.email ?? "");

      const localCurrency = localStorage.getItem("dashupp_currency");
      const localTimezone = localStorage.getItem("dashupp_timezone");
      const localWorkspace = localStorage.getItem("dashupp_workspace_id");
      if (localCurrency) setCurrency(localCurrency);
      if (localTimezone) setTimezone(localTimezone);
      if (localWorkspace) setActiveWorkspaceId(localWorkspace);

      const [{ data: settings }, { data: rules }, { data: ws }] =
        await Promise.all([
          supabase
            .from("user_settings")
            .select("currency, timezone")
            .eq("user_id", user.id)
            .single(),
          supabase
            .from("alert_rules")
            .select(
              "monthly_budget, spend_spike_pct, min_roas, alert_email, slack_webhook_url",
            )
            .eq("user_id", user.id)
            .single(),
          supabase
            .from("workspaces")
            .select("id, name")
            .eq("owner_id", user.id)
            .order("created_at", { ascending: true }),
        ]);

      if (settings) {
        if (settings.currency) setCurrency(settings.currency);
        if (settings.timezone) setTimezone(settings.timezone);
      }

      if (rules) {
        setMonthlyBudget(Number(rules.monthly_budget ?? 50000));
        setSpendSpikePct(Number(rules.spend_spike_pct ?? 30));
        setMinRoas(Number(rules.min_roas ?? 1.5));
        setAlertEmail(rules.alert_email ?? "");
        setSlackWebhookUrl(rules.slack_webhook_url ?? "");
      }

      if (ws) {
        setWorkspaces(ws);
        if (!localWorkspace && ws.length > 0) {
          setActiveWorkspaceId(ws[0].id);
        }
      }
    };

    loadSettings();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);

    localStorage.setItem("dashupp_currency", currency);
    localStorage.setItem("dashupp_timezone", timezone);

    const { data } = await supabase.auth.getUser();
    const user = data.user;

    if (user) {
      const [settingsRes, rulesRes] = await Promise.all([
        supabase.from("user_settings").upsert(
          {
            user_id: user.id,
            currency,
            timezone,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        ),
        supabase.from("alert_rules").upsert(
          {
            user_id: user.id,
            monthly_budget: monthlyBudget,
            spend_spike_pct: spendSpikePct,
            min_roas: minRoas,
            alert_email: alertEmail.trim() || null,
            slack_webhook_url: slackWebhookUrl.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        ),
      ]);

      if (settingsRes.error || rulesRes.error) {
        setErrorMsg(
          settingsRes.error?.message ||
            rulesRes.error?.message ||
            "Failed to save settings.",
        );
        setSaving(false);
        return;
      }
    }

    setSaving(false);
    setSavedMsg("Settings & alert rules saved.");
  };

  const handleCreateWorkspace = async () => {
    const trimmed = newWorkspaceName.trim();
    if (!trimmed) return;

    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return;

    const { data: created, error } = await supabase
      .from("workspaces")
      .insert({ owner_id: user.id, name: trimmed })
      .select("id, name")
      .single();

    if (!error && created) {
      setWorkspaces((prev) => [...prev, created]);
      setActiveWorkspaceId(created.id);
      localStorage.setItem("dashupp_workspace_id", created.id);
      setNewWorkspaceName("");
    }
  };

  return (
    <div className="p-6 max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-gray-500">
          Manage your account, client workspaces, and alert thresholds.
        </p>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--border)] space-y-4">
        <h2 className="text-lg font-semibold">Account</h2>
        <div>
          <p className="text-xs text-gray-400 uppercase">Signed in as</p>
          <p className="text-sm font-medium mt-1">{email || "Loading..."}</p>
        </div>
        <div className="flex gap-4 text-sm">
          <Link href="/dashboard/integrations" className="underline">
            Manage ad integrations →
          </Link>
          <Link href="/dashboard/billing" className="underline">
            Manage plan & billing →
          </Link>
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--border)] space-y-4">
        <h2 className="text-lg font-semibold">Workspaces</h2>
        <p className="text-xs text-gray-400">
          Organize client brands or separate ad accounts into workspaces.
        </p>

        {workspaces.length > 0 && (
          <select
            value={activeWorkspaceId}
            onChange={(e) => {
              setActiveWorkspaceId(e.target.value);
              localStorage.setItem("dashupp_workspace_id", e.target.value);
            }}
            className="w-full px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={newWorkspaceName}
            onChange={(e) => setNewWorkspaceName(e.target.value)}
            placeholder="New workspace name (e.g. Acme Client)"
            className="flex-1 px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
          />
          <button
            onClick={handleCreateWorkspace}
            className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)]"
          >
            Add
          </button>
        </div>
      </div>

      <div className="p-6 rounded-2xl border border-[var(--border)] space-y-4">
        <h2 className="text-lg font-semibold">Preferences & Alert Rules</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex flex-col gap-1">
            <label htmlFor="currency-select" className="text-xs text-gray-400">
              Display Currency
            </label>
            <select
              id="currency-select"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="timezone-select" className="text-xs text-gray-400">
              Timezone
            </label>
            <select
              id="timezone-select"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            >
              {TIMEZONES.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="budget-input" className="text-xs text-gray-400">
              Monthly Budget Cap (₹)
            </label>
            <input
              id="budget-input"
              type="number"
              value={monthlyBudget}
              onChange={(e) => setMonthlyBudget(Number(e.target.value))}
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="spike-input" className="text-xs text-gray-400">
              Spend Spike Alert (%)
            </label>
            <input
              id="spike-input"
              type="number"
              value={spendSpikePct}
              onChange={(e) => setSpendSpikePct(Number(e.target.value))}
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="roas-input" className="text-xs text-gray-400">
              Minimum ROAS Target (x)
            </label>
            <input
              id="roas-input"
              type="number"
              step="0.1"
              value={minRoas}
              onChange={(e) => setMinRoas(Number(e.target.value))}
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </div>

          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor="alert-email-input" className="text-xs text-gray-400">
              Alert Email (for daily cron alerts)
            </label>
            <input
              id="alert-email-input"
              type="email"
              value={alertEmail}
              onChange={(e) => setAlertEmail(e.target.value)}
              placeholder="you@company.com"
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </div>

          <div className="flex flex-col gap-1 sm:col-span-2">
            <label
              htmlFor="slack-webhook-input"
              className="text-xs text-gray-400"
            >
              Slack Webhook URL (optional)
            </label>
            <input
              id="slack-webhook-input"
              type="url"
              value={slackWebhookUrl}
              onChange={(e) => setSlackWebhookUrl(e.target.value)}
              placeholder="https://hooks.slack.com/services/..."
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-2">
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Preferences"}
          </button>
          {savedMsg && <span className="text-sm text-green-500">{savedMsg}</span>}
          {errorMsg && <span className="text-sm text-red-500">{errorMsg}</span>}
        </div>
      </div>
    </div>
  );
}
