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

export function formatMoney(
  amount: number,
  code?: string | null,
  decimals = 2,
): string {
  const symbol = getCurrencySymbol(code);
  return `${symbol}${Number(amount || 0).toFixed(decimals)}`;
}

export function getStoredCurrency(): string {
  if (typeof window === "undefined") return "INR";
  return localStorage.getItem("dashupp_currency") || "INR";
}
