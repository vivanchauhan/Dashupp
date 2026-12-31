"use client";

import { useState } from "react";
import KPICard from "@/components/KPICard";
import SpendChart from "@/components/SpendChart";
import { formatMoney, formatNumber } from "@/lib/currency";
import { Campaign, MetricTotals, TimeSeriesPoint } from "@/types/campaign";

type Props = {
  title: string;
  agencyName: string | null;
  platform: "facebook" | "google" | "all";
  dateRange: string;
  currency: string;
  syncedAt: string | null;
  campaigns: Campaign[];
  totals: MetricTotals;
  timeSeries: TimeSeriesPoint[];
  compareSeries: {
    facebook: TimeSeriesPoint[];
    google: TimeSeriesPoint[];
  };
};

const RANGE_LABELS: Record<string, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  max: "All time",
};

const PLATFORM_LABELS: Record<string, string> = {
  facebook: "Meta Ads",
  google: "Google Ads",
  all: "Meta & Google Ads",
};

export default function SharedReportView({
  title,
  agencyName,
  platform,
  dateRange,
  currency,
  syncedAt,
  campaigns,
  totals,
  timeSeries,
  compareSeries,
}: Props) {
  const [metric, setMetric] = useState("spend");

  const ctr =
    totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0;
  const cpc = totals.clicks > 0 ? totals.spend / totals.clicks : 0;
  const cpa = totals.conversions > 0 ? totals.spend / totals.conversions : 0;
  const roas = totals.spend > 0 ? totals.conversionValue / totals.spend : 0;

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)] px-6 py-10">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* White-Label Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-[var(--border)]">
          <div className="space-y-1">
            {agencyName && (
              <p className="text-xs font-semibold uppercase tracking-widest text-indigo-400">
                {agencyName}
              </p>
            )}
            <h1 className="text-3xl font-bold">{title}</h1>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-gray-400">
              <span className="px-2.5 py-1 rounded-full border border-[var(--border)]">
                {PLATFORM_LABELS[platform] ?? platform}
              </span>
              <span className="px-2.5 py-1 rounded-full border border-[var(--border)]">
                {RANGE_LABELS[dateRange] ?? dateRange}
              </span>
              {syncedAt && (
                <span>
                  Updated {new Date(syncedAt).toLocaleString()}
                </span>
              )}
            </div>
          </div>

          <button
            onClick={() => window.print()}
            className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)] print:hidden"
          >
            Print / Save PDF
          </button>
        </header>

        {/* 8-Card KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KPICard
            title="Total Spend"
            value={
              totals.spend > 0 ? formatMoney(totals.spend, currency, 2) : "—"
            }
          />
          <KPICard
            title="Clicks"
            value={
              totals.clicks > 0 ? formatNumber(totals.clicks, currency) : "—"
            }
          />
          <KPICard
            title="Impressions"
            value={
              totals.impressions > 0
                ? formatNumber(totals.impressions, currency)
                : "—"
            }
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

        {/* Daily Trend Chart */}
        <section className="space-y-4">
          <div className="flex flex-wrap gap-2 print:hidden">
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
        </section>

        {/* Campaign Breakdown Table */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Campaign Breakdown</h2>
          {campaigns.length === 0 ? (
            <p className="text-sm text-gray-500 p-6 rounded-2xl border border-[var(--border)]">
              No synced campaign data found for this report period yet. Open the
              dashboard to sync this range first.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border)]">
              <table className="w-full text-sm text-left">
                <thead className="border-b border-[var(--border)] text-xs uppercase text-gray-400">
                  <tr>
                    <th className="px-4 py-3">Campaign</th>
                    <th className="px-4 py-3">Platform</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Spend</th>
                    <th className="px-4 py-3 text-right">Impr.</th>
                    <th className="px-4 py-3 text-right">Clicks</th>
                    <th className="px-4 py-3 text-right">CTR</th>
                    <th className="px-4 py-3 text-right">CPC</th>
                    <th className="px-4 py-3 text-right">Conv.</th>
                    <th className="px-4 py-3 text-right">ROAS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {campaigns.map((c) => {
                    const rowCtr =
                      c.impressions > 0 ? (c.clicks / c.impressions) * 100 : 0;
                    const rowCpc = c.clicks > 0 ? c.spend / c.clicks : 0;
                    const rowRoas =
                      c.spend > 0 ? c.conversionValue / c.spend : 0;

                    return (
                      <tr key={`${c.platform}-${c.id}`}>
                        <td className="px-4 py-3 font-medium">{c.name}</td>
                        <td className="px-4 py-3">
                          {c.platform === "facebook" ? "Meta" : "Google"}
                        </td>
                        <td className="px-4 py-3">{c.status}</td>
                        <td className="px-4 py-3 text-right">
                          {formatMoney(c.spend, currency, 2)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatNumber(c.impressions, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatNumber(c.clicks, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {rowCtr.toFixed(2)}%
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatMoney(rowCpc, currency, 2)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {formatNumber(c.conversions, currency)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {rowRoas > 0 ? `${rowRoas.toFixed(2)}x` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <footer className="pt-6 border-t border-[var(--border)] text-xs text-gray-500 flex flex-wrap justify-between gap-2">
          <span>
            {agencyName ? `Prepared by ${agencyName}` : "Shared Ad Report"}
          </span>
          <span>Read-only client report</span>
        </footer>
      </div>
    </div>
  );
}
