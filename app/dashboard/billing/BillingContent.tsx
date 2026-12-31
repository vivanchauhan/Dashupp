"use client";

import { useState } from "react";

const PLANS = [
  {
    id: "starter",
    name: "Starter",
    price: "$0",
    period: "/month",
    description: "For solo founders testing Meta & Google Ads tracking.",
    features: [
      "1 Workspace",
      "Up to 2 Ad Accounts",
      "7-day & 30-day insights",
      "CSV exports",
    ],
    cta: "Current Plan",
    disabled: true,
  },
  {
    id: "pro",
    name: "Pro",
    price: "$29",
    period: "/month",
    description: "For growing marketers who need alerts and daily caching.",
    features: [
      "Up to 5 Workspaces",
      "Unlimited Ad Accounts",
      "Smart Spend & ROAS Alerts",
      "15-minute Supabase Caching",
    ],
    cta: "Upgrade to Pro",
    disabled: false,
  },
  {
    id: "agency",
    name: "Agency",
    price: "$79",
    period: "/month",
    description: "For agencies managing multiple client ad accounts.",
    features: [
      "Unlimited Workspaces",
      "Unlimited Ad Accounts",
      "Client-ready PDF & CSV Reports",
      "Priority Sync & Support",
    ],
    cta: "Upgrade to Agency",
    disabled: false,
  },
];

export default function BillingContent() {
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleUpgrade = async (planId: string) => {
    setLoadingPlan(planId);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: planId }),
      });

      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
        return;
      }

      setStatusMsg(
        data.message || data.error || "Unable to start checkout session.",
      );
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="p-6 max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Plans & Billing</h1>
        <p className="text-sm text-gray-500">
          Choose the plan that fits your ad spend and client workspace needs.
        </p>
      </div>

      {statusMsg && (
        <div className="p-4 rounded-xl border border-yellow-500/40 bg-yellow-500/10 text-sm text-yellow-200">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {PLANS.map((plan) => (
          <div
            key={plan.id}
            className="p-6 rounded-2xl border border-[var(--border)] bg-[var(--background)] flex flex-col justify-between space-y-6"
          >
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">{plan.name}</h2>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-bold">{plan.price}</span>
                <span className="text-xs text-gray-400">{plan.period}</span>
              </div>
              <p className="text-sm text-gray-400">{plan.description}</p>

              <ul className="space-y-2 pt-2 text-sm">
                {plan.features.map((f) => (
                  <li key={f} className="text-gray-300">
                    • {f}
                  </li>
                ))}
              </ul>
            </div>

            <button
              onClick={() => handleUpgrade(plan.id)}
              disabled={plan.disabled || loadingPlan === plan.id}
              className="w-full py-2.5 px-4 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)] disabled:opacity-40"
            >
              {loadingPlan === plan.id ? "Redirecting..." : plan.cta}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
