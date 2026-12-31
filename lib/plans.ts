export type PlanTier = "starter" | "pro" | "agency";

export type PlanLimits = {
  maxWorkspaces: number;
  allowExtendedRanges: boolean; // 90d and All time
  allowSmartAlerts: boolean;
  label: string;
};

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  starter: {
    maxWorkspaces: 1,
    allowExtendedRanges: false,
    allowSmartAlerts: false,
    label: "Starter",
  },
  pro: {
    maxWorkspaces: 5,
    allowExtendedRanges: true,
    allowSmartAlerts: true,
    label: "Pro",
  },
  agency: {
    maxWorkspaces: Number.POSITIVE_INFINITY,
    allowExtendedRanges: true,
    allowSmartAlerts: true,
    label: "Agency",
  },
};

export function isPaywallEnabled(): boolean {
  return process.env.NEXT_PUBLIC_ENABLE_PAYWALL === "true";
}

export function canUseDateRange(plan: PlanTier, dateRange: string): boolean {
  if (!isPaywallEnabled()) return true;
  if (dateRange === "90d" || dateRange === "max") {
    return PLAN_LIMITS[plan].allowExtendedRanges;
  }
  return true;
}

export function canUseSmartAlerts(plan: PlanTier): boolean {
  if (!isPaywallEnabled()) return true;
  return PLAN_LIMITS[plan].allowSmartAlerts;
}
