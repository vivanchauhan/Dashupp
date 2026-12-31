"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { TimeSeriesPoint } from "@/types/campaign";
import { formatMoney } from "@/lib/currency";

type Props = {
  data: TimeSeriesPoint[];
  metric: string;
  currency?: string;
  compareSeries?: {
    facebook: TimeSeriesPoint[];
    google: TimeSeriesPoint[];
  };
};

function formatDateLabel(isoDate: string) {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

function getMetricValue(point: TimeSeriesPoint, metric: string): number {
  switch (metric) {
    case "ctr":
      return point.impressions > 0
        ? (point.clicks / point.impressions) * 100
        : 0;
    case "cpc":
      return point.clicks > 0 ? point.spend / point.clicks : 0;
    case "roas":
      return point.spend > 0 ? point.conversionValue / point.spend : 0;
    case "clicks":
      return point.clicks || 0;
    case "impressions":
      return point.impressions || 0;
    case "conversions":
      return point.conversions || 0;
    default:
      return point.spend || 0;
  }
}

export default function SpendChart({
  data,
  metric,
  currency = "INR",
  compareSeries,
}: Props) {
  const showComparison =
    !!compareSeries &&
    compareSeries.facebook.length > 0 &&
    compareSeries.google.length > 0;

  const formatTooltipValue = (rawValue: number | string | undefined) => {
    const value = Number(rawValue ?? 0);
    if (metric === "ctr") return `${value.toFixed(2)}%`;
    if (metric === "cpc" || metric === "spend") {
      return formatMoney(value, currency, 2);
    }
    if (metric === "roas") return `${value.toFixed(2)}x`;
    return value.toLocaleString();
  };

  if (showComparison && compareSeries) {
    const allDates = Array.from(
      new Set([
        ...compareSeries.facebook.map((p) => p.date),
        ...compareSeries.google.map((p) => p.date),
      ]),
    ).sort((a, b) => a.localeCompare(b));

    const fbByDate = new Map(compareSeries.facebook.map((p) => [p.date, p]));
    const googleByDate = new Map(compareSeries.google.map((p) => [p.date, p]));

    const compareData = allDates.map((date) => {
      const fb = fbByDate.get(date);
      const g = googleByDate.get(date);
      return {
        date: formatDateLabel(date),
        Meta: fb ? getMetricValue(fb, metric) : 0,
        Google: g ? getMetricValue(g, metric) : 0,
      };
    });

    return (
      <div className="p-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-sm">
        <h2 className="text-lg font-semibold mb-1">
          {metric.toUpperCase()} Comparison
        </h2>
        <p className="text-xs text-gray-400 mb-4">
          Daily Meta vs Google {metric} trend
        </p>

        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={compareData}>
            <XAxis dataKey="date" />
            <YAxis />
            <Tooltip
              formatter={(value) =>
                formatTooltipValue(value as number | string | undefined)
              }
            />
            <Legend />
            <Line
              type="monotone"
              dataKey="Meta"
              stroke="#818cf8"
              strokeWidth={2}
            />
            <Line
              type="monotone"
              dataKey="Google"
              stroke="#38bdf8"
              strokeWidth={2}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const chartData = data.map((point) => ({
    date: formatDateLabel(point.date),
    [metric]: getMetricValue(point, metric),
  }));

  return (
    <div className="p-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] shadow-sm">
      <h2 className="text-lg font-semibold mb-1">
        {metric.toUpperCase()} Overview
      </h2>
      <p className="text-xs text-gray-400 mb-4">Daily {metric} trend</p>

      {chartData.length === 0 ? (
        <p className="text-sm text-gray-500 py-16 text-center">
          No daily trend data available for this period.
        </p>
      ) : (
        <ResponsiveContainer width="100%" height={250}>
          <LineChart data={chartData}>
            <XAxis dataKey="date" />
            <YAxis />
            <Tooltip
              formatter={(value) =>
                formatTooltipValue(value as number | string | undefined)
              }
            />
            <Line type="monotone" dataKey={metric} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
