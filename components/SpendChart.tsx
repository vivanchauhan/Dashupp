"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { TimeSeriesPoint } from "@/types/campaign";
import { formatMoney } from "@/lib/currency";

type Props = {
  data: TimeSeriesPoint[];
  metric: string;
  currency?: string;
};

function formatDateLabel(isoDate: string) {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[1]}/${parts[2]}`;
}

export default function SpendChart({ data, metric, currency = "INR" }: Props) {
  const chartData = data.map((point) => {
    const ctr =
      point.impressions > 0 ? (point.clicks / point.impressions) * 100 : 0;
    const cpc = point.clicks > 0 ? point.spend / point.clicks : 0;
    const roas = point.spend > 0 ? point.conversionValue / point.spend : 0;

    return {
      date: formatDateLabel(point.date),
      spend: point.spend || 0,
      clicks: point.clicks || 0,
      impressions: point.impressions || 0,
      conversions: point.conversions || 0,
      ctr,
      cpc,
      roas,
    };
  });

  const formatTooltipValue = (rawValue: number | string | undefined) => {
    const value = Number(rawValue ?? 0);
    if (metric === "ctr") return `${value.toFixed(2)}%`;
    if (metric === "cpc" || metric === "spend") {
      return formatMoney(value, currency, 2);
    }
    if (metric === "roas") return `${value.toFixed(2)}x`;
    return value.toLocaleString();
  };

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
