export type CurrencyCode = "INR" | "USD" | "EUR" | "GBP";

const SYMBOLS: Record<string, string> = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
};

export function getCurrencySymbol(code?: string | null): string {
  if (!code) return "₹";
  return SYMBOLS[code.toUpperCase()] ?? "₹";
}

function getLocale(code?: string | null): string {
  return (code || "INR").toUpperCase() === "INR" ? "en-IN" : "en-US";
}

export function formatMoney(
  amount: number,
  code?: string | null,
  decimals = 2,
): string {
  const symbol = getCurrencySymbol(code);
  const formatted = Number(amount || 0).toLocaleString(getLocale(code), {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${symbol}${formatted}`;
}

export function formatNumber(amount: number, code?: string | null): string {
  return Math.round(Number(amount || 0)).toLocaleString(getLocale(code));
}

export function getStoredCurrency(): string {
  if (typeof window === "undefined") return "INR";
  return localStorage.getItem("dashupp_currency") || "INR";
}
