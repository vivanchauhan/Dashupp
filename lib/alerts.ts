import { Campaign, MetricChanges, MetricTotals } from "@/types/campaign";
import { formatMoney } from "@/lib/currency";

export type AlertRuleConfig = {
  monthlyBudget: number;
  spendSpikePct: number;
  minRoas: number;
};

export type DashboardAlert = {
  id: string;
  severity: "warning" | "info";
  title: string;
  message: string;
};

export const DEFAULT_ALERT_RULES: AlertRuleConfig = {
  monthlyBudget: 50000,
  spendSpikePct: 30,
  minRoas: 1.5,
};

/**
 * Evaluates campaign metrics and period changes against alert thresholds.
 */
export function evaluateDashboardAlerts(
  campaigns: Campaign[],
  totals: MetricTotals,
  changes: MetricChanges,
  rules: AlertRuleConfig = DEFAULT_ALERT_RULES,
  currency = "INR",
): DashboardAlert[] {
  const alerts: DashboardAlert[] = [];

  if (
    typeof changes.spend === "number" &&
    changes.spend >= rules.spendSpikePct &&
    totals.spend > 0
  ) {
    alerts.push({
      id: "spend-spike",
      severity: "warning",
      title: "Spend Spike Detected",
      message: `Total spend is up ${changes.spend.toFixed(1)}% vs the previous period (threshold: ${rules.spendSpikePct}%).`,
    });
  }

  if (rules.monthlyBudget > 0 && totals.spend >= rules.monthlyBudget * 0.8) {
    const pct = Math.min(100, (totals.spend / rules.monthlyBudget) * 100);
    alerts.push({
      id: "budget-pacing",
      severity: "warning",
      title: "Budget Pacing Warning",
      message: `Current period spend (${formatMoney(totals.spend, currency, 0)}) has reached ${pct.toFixed(0)}% of your ${formatMoney(rules.monthlyBudget, currency, 0)} budget cap.`,
    });
  }

  const roas = totals.spend > 0 ? totals.conversionValue / totals.spend : 0;
  if (totals.spend > 0 && totals.conversionValue > 0 && roas < rules.minRoas) {
    alerts.push({
      id: "low-roas",
      severity: "warning",
      title: "ROAS Below Target",
      message: `Blended ROAS is ${roas.toFixed(2)}x, below your ${rules.minRoas.toFixed(2)}x target.`,
    });
  }

  const zeroConvHighSpend = campaigns.filter(
    (c) => c.spend > 1000 && c.conversions === 0,
  );
  if (zeroConvHighSpend.length > 0) {
    alerts.push({
      id: "zero-conversions",
      severity: "info",
      title: `${zeroConvHighSpend.length} Campaign${zeroConvHighSpend.length > 1 ? "s" : ""} With 0 Conversions`,
      message: `High-spend campaign(s) without conversions: ${zeroConvHighSpend
        .slice(0, 2)
        .map((c) => c.name)
        .join(", ")}${zeroConvHighSpend.length > 2 ? "..." : ""}.`,
    });
  }

  return alerts;
}
