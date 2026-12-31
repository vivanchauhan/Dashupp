"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import KPICard from "@/components/KPICard";
import SpendChart from "@/components/SpendChart";
import FilterBar from "@/components/FilterBar";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import {
  Campaign,
  MetricChanges,
  MetricTotals,
  TimeSeriesPoint,
} from "@/types/campaign";
import {
  AlertRuleConfig,
  DEFAULT_ALERT_RULES,
  evaluateDashboardAlerts,
} from "@/lib/alerts";
import { formatMoney, formatNumber } from "@/lib/currency";
import { canUseDateRange, canUseSmartAlerts, PlanTier } from "@/lib/plans";

type AdsApiResponse = {
  campaigns?: Campaign[];
  changes?: MetricChanges;
  totals?: MetricTotals;
  prevTotals?: MetricTotals;
  timeSeries?: TimeSeriesPoint[];
  syncedAt?: string;
  cached?: boolean;
  error?: string;
  details?: string;
};

function computeChange(curr: number, prev: number) {
  if (prev === 0) {
    return curr === 0 ? 0 : 100;
  }
  return ((curr - prev) / prev) * 100;
}

export default function DashboardContent() {
  const router = useRouter();
  const [connected, setConnected] = useState(false);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [timeSeries, setTimeSeries] = useState<TimeSeriesPoint[]>([]);
  const [compareSeries, setCompareSeries] = useState<{
    facebook: TimeSeriesPoint[];
    google: TimeSeriesPoint[];
  }>({ facebook: [], google: [] });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [metric, setMetric] = useState("spend");
  const [sortBy, setSortBy] = useState("spend");
  const [plan, setPlan] = useState<PlanTier>("starter");
  const [changes, setChanges] = useState<MetricChanges>({});
  const [alertRules, setAlertRules] =
    useState<AlertRuleConfig>(DEFAULT_ALERT_RULES);

  const [dateRange, setDateRange] = useState("7d");
  const [platform, setPlatform] = useState("facebook");
  const [currency, setCurrency] = useState("INR");
  const [refreshTick, setRefreshTick] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const totals = campaigns.reduce(
    (acc, campaign) => {
      acc.spend += campaign.spend || 0;
      acc.clicks += campaign.clicks || 0;
      acc.impressions += campaign.impressions || 0;
      acc.conversions += campaign.conversions || 0;
      acc.conversionValue += campaign.conversionValue || 0;
      return acc;
    },
    {
      spend: 0,
      clicks: 0,
      impressions: 0,
      conversions: 0,
      conversionValue: 0,
    },
  );

  const ctr =
    totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0;
  const cpc = totals.clicks > 0 ? totals.spend / totals.clicks : 0;
  const cpa = totals.conversions > 0 ? totals.spend / totals.conversions : 0;
  const roas = totals.spend > 0 ? totals.conversionValue / totals.spend : 0;
  const alerts = canUseSmartAlerts(plan)
    ? evaluateDashboardAlerts(campaigns, totals, changes, alertRules, currency)
    : [];

  const dateRangeLocked = !canUseDateRange(plan, dateRange);

  const sortedCampaigns = useMemo(() => {
    const list = [...campaigns];
    list.sort((a, b) => {
      if (sortBy === "conversions") return b.conversions - a.conversions;
      if (sortBy === "clicks") return b.clicks - a.clicks;
      if (sortBy === "roas") {
        const roasA = a.spend > 0 ? a.conversionValue / a.spend : 0;
        const roasB = b.spend > 0 ? b.conversionValue / b.spend : 0;
        return roasB - roasA;
      }
      if (sortBy === "cpc") {
        const cpcA = a.clicks > 0 ? a.spend / a.clicks : Number.POSITIVE_INFINITY;
        const cpcB = b.clicks > 0 ? b.spend / b.clicks : Number.POSITIVE_INFINITY;
        return cpcA - cpcB;
      }
      return b.spend - a.spend;
    });
    return list;
  }, [campaigns, sortBy]);

  useEffect(() => {
    const loadPlan = async () => {
      const res = await fetch("/api/billing/plan");
      if (!res.ok) return;
      const json = await res.json();
      if (json.plan) setPlan(json.plan);
    };
    loadPlan();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const fetchAds = async () => {
      setLoading(true);
      setErrorMsg(null);

      const { data } = await supabase.auth.getUser();
      const user = data.user;

      if (!user) {
        if (!cancelled) setLoading(false);
        return;
      }

      const { data: integrations } = await supabase
        .from("integrations")
        .select("provider, connected")
        .eq("user_id", user.id);

      const { data: ruleRow } = await supabase
        .from("alert_rules")
        .select("monthly_budget, spend_spike_pct, min_roas")
        .eq("user_id", user.id)
        .single();

      const { data: settingsRow } = await supabase
        .from("user_settings")
        .select("currency")
        .eq("user_id", user.id)
        .single();

      if (!cancelled) {
        const chosenCurrency =
          settingsRow?.currency ||
          localStorage.getItem("dashupp_currency") ||
          "INR";
        setCurrency(chosenCurrency);
      }

      if (ruleRow && !cancelled) {
        setAlertRules({
          monthlyBudget: Number(ruleRow.monthly_budget ?? 50000),
          spendSpikePct: Number(ruleRow.spend_spike_pct ?? 30),
          minRoas: Number(ruleRow.min_roas ?? 1.5),
        });
      }

      const fbConnected = !!integrations?.find(
        (i) => i.provider === "facebook" && i.connected,
      );
      const googleConnected = !!integrations?.find(
        (i) => i.provider === "google" && i.connected,
      );

      const targets: Array<{ provider: "facebook" | "google"; url: string }> =
        [];
      if (platform === "facebook" && fbConnected) {
        targets.push({ provider: "facebook", url: "/api/facebook/ads" });
      } else if (platform === "google" && googleConnected) {
        targets.push({ provider: "google", url: "/api/google-ads" });
      } else if (platform === "all") {
        if (fbConnected) {
          targets.push({ provider: "facebook", url: "/api/facebook/ads" });
        }
        if (googleConnected) {
          targets.push({ provider: "google", url: "/api/google-ads" });
        }
      }

      if (targets.length === 0) {
        if (!cancelled) {
          setConnected(false);
          setCampaigns([]);
          setTimeSeries([]);
          setChanges({});
          setLoading(false);
        }
        return;
      }

      if (!cancelled) setConnected(true);

      const forceRefresh = refreshTick > 0;
      const responses = await Promise.all(
        targets.map(async ({ provider, url }) => {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dateRange, forceRefresh }),
          });
          const json: AdsApiResponse = await res.json();
          return { provider, ok: res.ok, json };
        }),
      );

      if (cancelled) return;

      const mergedCampaigns: Campaign[] = [];
      const currTotals: MetricTotals = {
        spend: 0,
        clicks: 0,
        impressions: 0,
        conversions: 0,
        conversionValue: 0,
      };
      const prevTotals: MetricTotals = {
        spend: 0,
        clicks: 0,
        impressions: 0,
        conversions: 0,
        conversionValue: 0,
      };
      const dateMap = new Map<string, TimeSeriesPoint>();
      const fbSeries: TimeSeriesPoint[] = [];
      const googleSeries: TimeSeriesPoint[] = [];
      const errors: string[] = [];

      for (const { provider, ok, json } of responses) {
        if (!ok) {
          if (json.details || json.error) {
            errors.push(json.details || json.error || "API request failed");
          }
          continue;
        }
        if (json.campaigns) {
          mergedCampaigns.push(...json.campaigns);
        }
        if (json.totals) {
          currTotals.spend += json.totals.spend || 0;
          currTotals.clicks += json.totals.clicks || 0;
          currTotals.impressions += json.totals.impressions || 0;
          currTotals.conversions += json.totals.conversions || 0;
          currTotals.conversionValue += json.totals.conversionValue || 0;
        }
        if (json.prevTotals) {
          prevTotals.spend += json.prevTotals.spend || 0;
          prevTotals.clicks += json.prevTotals.clicks || 0;
          prevTotals.impressions += json.prevTotals.impressions || 0;
          prevTotals.conversions += json.prevTotals.conversions || 0;
          prevTotals.conversionValue += json.prevTotals.conversionValue || 0;
        }
        if (json.timeSeries) {
          if (provider === "facebook") fbSeries.push(...json.timeSeries);
          if (provider === "google") googleSeries.push(...json.timeSeries);
          for (const pt of json.timeSeries) {
            const existing = dateMap.get(pt.date);
            if (existing) {
              existing.spend += pt.spend || 0;
              existing.clicks += pt.clicks || 0;
              existing.impressions += pt.impressions || 0;
              existing.conversions += pt.conversions || 0;
              existing.conversionValue += pt.conversionValue || 0;
            } else {
              dateMap.set(pt.date, { ...pt });
            }
          }
        }
      }

      if (errors.length > 0 && mergedCampaigns.length === 0) {
        setErrorMsg(errors.join(" | "));
      }

      setCampaigns(mergedCampaigns);
      setCompareSeries({ facebook: fbSeries, google: googleSeries });
      setTimeSeries(
        Array.from(dateMap.values()).sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      );

      if (targets.length === 1 && responses[0].ok && responses[0].json.changes) {
        setChanges(responses[0].json.changes);
      } else {
        setChanges({
          spend: computeChange(currTotals.spend, prevTotals.spend),
          clicks: computeChange(currTotals.clicks, prevTotals.clicks),
          impressions: computeChange(
            currTotals.impressions,
            prevTotals.impressions,
          ),
          conversions: computeChange(
            currTotals.conversions,
            prevTotals.conversions,
          ),
        });
      }

      const latestSynced = responses
        .map((r) => r.json.syncedAt)
        .filter((s): s is string => Boolean(s))
        .sort()
        .pop();
      if (latestSynced) {
        setLastSyncedAt(latestSynced);
      }

      setLoading(false);
    };

    fetchAds();

    return () => {
      cancelled = true;
    };
  }, [dateRange, platform, refreshTick]);

  const heading =
    platform === "facebook"
      ? "Facebook Campaigns"
      : platform === "google"
        ? "Google Ads Campaigns"
        : "All Campaigns";

  const disconnectedMessage =
    platform === "facebook"
      ? "Connect your Facebook Ads account to view campaigns"
      : platform === "google"
        ? "Connect your Google Ads account to view campaigns"
        : "Connect Facebook Ads or Google Ads to view campaigns";

  return (
    <div className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar
          dateRange={dateRange}
          setDateRange={setDateRange}
          platform={platform}
          setPlatform={setPlatform}
        />

        <div className="flex items-center gap-3 mb-6">
          {lastSyncedAt && (
            <span className="text-xs text-gray-400">
              Synced {new Date(lastSyncedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => setRefreshTick((n) => n + 1)}
            disabled={loading}
            className="px-3 py-2 rounded-lg border border-[var(--border)] text-sm hover:bg-[var(--muted)] disabled:opacity-50"
          >
            {loading ? "Syncing..." : "Refresh"}
          </button>
        </div>
      </div>

      {dateRangeLocked ? (
        <div className="mt-6 p-8 border border-[var(--border)] rounded-2xl text-center space-y-3">
          <p className="text-lg font-semibold">
            Extended Date Ranges Are a Pro Feature
          </p>
          <p className="text-sm text-gray-400">
            Upgrade to Pro or Agency to unlock Last 90 days and All time
            analytics.
          </p>
          <Link
            href="/dashboard/billing"
            className="inline-block mt-2 px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)]"
          >
            View Plans →
          </Link>
        </div>
      ) : loading ? (
        <div className="mt-6 space-y-6 animate-pulse">
          <div className="h-8 w-56 rounded-lg bg-[var(--muted)]" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-28 rounded-2xl border border-[var(--border)] bg-[var(--muted)]/50"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {Array.from({ length: 2 }).map((_, idx) => (
              <div
                key={idx}
                className="h-32 rounded-2xl border border-[var(--border)] bg-[var(--muted)]/50"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border border-[var(--border)] bg-[var(--muted)]/50" />
        </div>
      ) : !connected ? (
        <div className="mt-6 p-6 border border-[var(--border)] rounded-xl text-center">
          <p className="text-gray-500 mb-3">{disconnectedMessage}</p>

          <button
            onClick={() => router.push("/dashboard/integrations")}
            className="mt-2 p-2 rounded-lg hover:bg-[var(--muted)]"
          >
            Go to Integrations
          </button>
        </div>
      ) : (
        <>
          <h1 className="text-2xl font-bold mb-4 mt-6">{heading}</h1>

          {alerts.length > 0 && (
            <div className="mb-6 space-y-2">
              {alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`p-4 rounded-xl border text-sm ${
                    alert.severity === "warning"
                      ? "border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-200"
                      : "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-200"
                  }`}
                >
                  <p className="font-semibold">{alert.title}</p>
                  <p className="text-xs opacity-90 mt-0.5">{alert.message}</p>
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
            <p className="text-sm text-red-500 mb-4">{errorMsg}</p>
          )}

          {/* KPI CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <KPICard
              title="Total Spend"
              value={
                totals.spend > 0 ? formatMoney(totals.spend, currency, 2) : "—"
              }
              change={changes?.spend}
            />

            <KPICard
              title="Clicks"
              value={
                totals.clicks > 0 ? formatNumber(totals.clicks, currency) : "—"
              }
              change={changes?.clicks}
            />

            <KPICard
              title="Impressions"
              value={
                totals.impressions > 0
                  ? formatNumber(totals.impressions, currency)
                  : "—"
              }
              change={changes?.impressions}
            />

            <KPICard
              title="CTR"
              value={ctr > 0 ? `${ctr.toFixed(2)}%` : "—"}
            />

            <KPICard
              title="CPC"
              value={cpc > 0 ? formatMoney(cpc, currency, 2) : "—"}
            />

            <KPICard
              title="Conversions"
              value={
                totals.conversions > 0
                  ? formatNumber(totals.conversions, currency)
                  : "—"
              }
              change={changes?.conversions}
            />

            <KPICard
              title="CPA"
              value={cpa > 0 ? formatMoney(cpa, currency, 2) : "—"}
            />

            <KPICard
              title="ROAS"
              value={roas > 0 ? `${roas.toFixed(2)}x` : "—"}
            />
          </div>

          {/* CAMPAIGNS */}
          <div className="mt-8 pt-6 border-t border-[var(--border)]">
            {sortedCampaigns.length === 0 ? (
              <p className="text-gray-500">No campaigns found</p>
            ) : (
              <>
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-sm font-medium text-gray-400 uppercase tracking-wide">
                    Campaigns ({sortedCampaigns.length})
                  </h2>
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort campaigns"
                    className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs"
                  >
                    <option value="spend">Sort: Highest Spend</option>
                    <option value="conversions">Sort: Most Conversions</option>
                    <option value="clicks">Sort: Most Clicks</option>
                    <option value="roas">Sort: Highest ROAS</option>
                    <option value="cpc">Sort: Lowest CPC</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-1 lg:grid-cols-2 gap-4">
                  {sortedCampaigns.map((c) => (
                  <div
                    key={`${c.platform}-${c.id}`}
                    className="p-5 rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-sm hover:shadow-lg hover:-translate-y-1 transition-all duration-200"
                  >
                    <div className="flex justify-between items-center mb-4 gap-2">
                      <h2 className="font-semibold text-lg truncate">
                        {c.name}
                      </h2>

                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-xs px-2 py-1 rounded-full font-medium ${
                            c.platform === "google"
                              ? "bg-blue-100 text-blue-600"
                              : "bg-indigo-100 text-indigo-600"
                          }`}
                        >
                          {c.platform === "google" ? "Google" : "Meta"}
                        </span>

                        <span
                          className={`text-xs px-2 py-1 rounded-full ${
                            c.status === "ACTIVE" || c.status === "ENABLED"
                              ? "bg-green-100 text-green-600"
                              : c.status === "PAUSED"
                                ? "bg-yellow-100 text-yellow-600"
                                : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-4 mt-4 text-sm">
                      <div>
                        <p className="text-gray-500">Spend</p>
                        <p className="font-medium">
                          {formatMoney(c.spend, currency, 2)}
                        </p>
                      </div>

                      <div>
                        <p className="text-gray-500">Clicks</p>
                        <p className="font-medium">
                          {formatNumber(c.clicks, currency)}
                        </p>
                      </div>

                      <div>
                        <p className="text-gray-500">Impressions</p>
                        <p className="font-medium">
                          {formatNumber(c.impressions, currency)}
                        </p>
                      </div>

                      <div>
                        <p className="text-gray-500">Conversions</p>
                        <p className="font-medium">
                          {formatNumber(c.conversions, currency)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
                </div>
              </>
            )}
          </div>

          <div className="mt-8 mb-8">
            <p className="text-sm text-gray-500 mb-3">
              Overview of your ad performance over time. Analyze trends and
              optimize your campaigns for better results.
            </p>
            <div className="flex flex-wrap gap-2 mb-4">
              {[
                "spend",
                "clicks",
                "impressions",
                "ctr",
                "cpc",
                "conversions",
                "roas",
              ].map((m) => (
                <button
                  key={m}
                  onClick={() => setMetric(m)}
                  className={`px-3 py-1 rounded-lg border text-sm transition-colors ${
                    metric === m
                      ? "bg-[var(--foreground)] text-[var(--background)] border-[var(--foreground)] font-medium"
                      : "border-[var(--border)] hover:bg-[var(--muted)]"
                  }`}
                >
                  {m.toUpperCase()}
                </button>
              ))}
            </div>
            <SpendChart
              data={timeSeries}
              metric={metric}
              currency={currency}
              compareSeries={platform === "all" ? compareSeries : undefined}
            />
          </div>
        </>
      )}
    </div>
  );
}
