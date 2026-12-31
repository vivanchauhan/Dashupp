export type AdPlatform = "facebook" | "google";

export type Campaign = {
  id: string;
  name: string;
  status: string;
  platform: AdPlatform;
  spend: number;
  clicks: number;
  impressions: number;
  conversions: number;
  conversionValue: number;
};

export type TimeSeriesPoint = {
  date: string;
  spend: number;
  clicks: number;
  impressions: number;
  conversions: number;
  conversionValue: number;
};

export type MetricChanges = {
  spend?: number;
  clicks?: number;
  impressions?: number;
  conversions?: number;
};

export type MetricTotals = {
  spend: number;
  clicks: number;
  impressions: number;
  conversions: number;
  conversionValue: number;
};
