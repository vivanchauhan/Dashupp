"use client";

import { useEffect, useMemo, useState } from "react";
import FilterBar from "@/components/FilterBar";
import { supabase } from "@/lib/supabase";
import { Campaign } from "@/types/campaign";
import { formatMoney, formatNumber } from "@/lib/currency";

type SharedReport = {
  id: string;
  token: string;
  title: string;
  agency_name: string | null;
  platform: string;
  date_range: string;
  currency: string;
  created_at: string;
};

function escapeCsvCell(value: string | number) {
  const str = String(value);
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export default function ReportsContent() {
  const [dateRange, setDateRange] = useState("7d");
  const [platform, setPlatform] = useState("all");
  const [search, setSearch] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [currency, setCurrency] = useState("INR");
  const [sharedReports, setSharedReports] = useState<SharedReport[]>([]);
  const [showSharePanel, setShowSharePanel] = useState(false);
  const [shareTitle, setShareTitle] = useState("");
  const [shareAgency, setShareAgency] = useState("");
  const [creatingShare, setCreatingShare] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const loadShared = async () => {
      const res = await fetch("/api/reports/share");
      if (!res.ok) return;
      const json = await res.json();
      setSharedReports(json.reports ?? []);
    };
    loadShared();
  }, []);

  const handleCreateShare = async () => {
    setCreatingShare(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/reports/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: shareTitle || `Ad Report (${dateRange})`,
          agencyName: shareAgency,
          platform,
          dateRange,
          currency,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error || "Failed to create share link.");
        return;
      }
      if (json.report) {
        setSharedReports((prev) => [json.report, ...prev]);
        setShareTitle("");
      }
    } finally {
      setCreatingShare(false);
    }
  };

  const handleRevokeShare = async (id: string) => {
    const res = await fetch("/api/reports/share", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      setSharedReports((prev) => prev.filter((r) => r.id !== id));
    }
  };

  const handleCopyShare = async (report: SharedReport) => {
    const url = `${window.location.origin}/share/${report.token}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(report.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  useEffect(() => {
    let cancelled = false;

    const loadReports = async () => {
      setLoading(true);
      setErrorMsg(null);
      const { data } = await supabase.auth.getUser();
      const user = data.user;

      if (!user) {
        if (!cancelled) setLoading(false);
        return;
      }

      const { data: settingsRow } = await supabase
        .from("user_settings")
        .select("currency")
        .eq("user_id", user.id)
        .single();

      if (!cancelled) {
        setCurrency(
          settingsRow?.currency ||
            localStorage.getItem("dashupp_currency") ||
            "INR",
        );
      }

      const { data: integrations } = await supabase
        .from("integrations")
        .select("provider, connected")
        .eq("user_id", user.id);

      const fbConnected = !!integrations?.find(
        (i) => i.provider === "facebook" && i.connected,
      );
      const googleConnected = !!integrations?.find(
        (i) => i.provider === "google" && i.connected,
      );

      const urls: string[] = [];
      if ((platform === "facebook" || platform === "all") && fbConnected) {
        urls.push("/api/facebook/ads");
      }
      if ((platform === "google" || platform === "all") && googleConnected) {
        urls.push("/api/google-ads");
      }

      if (urls.length === 0) {
        if (!cancelled) {
          setCampaigns([]);
          setLoading(false);
        }
        return;
      }

      const errors: string[] = [];
      const responses = await Promise.all(
        urls.map(async (url) => {
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ dateRange }),
          });
          const json = await res.json().catch(() => ({}));
          if (!res.ok) {
            errors.push(json.details || json.error || "Failed to load report data");
            return [];
          }
          return (json.campaigns ?? []) as Campaign[];
        }),
      );

      if (!cancelled) {
        setCampaigns(responses.flat());
        if (errors.length > 0 && responses.flat().length === 0) {
          setErrorMsg(errors.join(" | "));
        }
        setLoading(false);
      }
    };

    loadReports();

    return () => {
      cancelled = true;
    };
  }, [dateRange, platform]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return campaigns;
    return campaigns.filter((c) => c.name.toLowerCase().includes(q));
  }, [campaigns, search]);

  const exportCsv = () => {
    const headers = [
      "Campaign",
      "Platform",
      "Status",
      "Spend",
      "Impressions",
      "Clicks",
      "CTR (%)",
      "CPC",
      "Conversions",
      "CPA",
      "ROAS",
    ];

    const rows = filtered.map((c) => {
      const ctr = c.impressions > 0 ? (c.clicks / c.impressions) * 100 : 0;
      const cpc = c.clicks > 0 ? c.spend / c.clicks : 0;
      const cpa = c.conversions > 0 ? c.spend / c.conversions : 0;
      const roas = c.spend > 0 ? c.conversionValue / c.spend : 0;

      return [
        escapeCsvCell(c.name),
        c.platform,
        c.status,
        c.spend.toFixed(2),
        c.impressions,
        c.clicks,
        ctr.toFixed(2),
        cpc.toFixed(2),
        Math.round(c.conversions),
        cpa.toFixed(2),
        roas.toFixed(2),
      ].join(",");
    });

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `dashupp-report-${platform}-${dateRange}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-sm text-gray-500">
            Export campaign performance across your connected ad platforms.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setShowSharePanel((v) => !v)}
            className="px-4 py-2 rounded-lg border border-[var(--border)] bg-[var(--foreground)] text-[var(--background)] text-sm font-medium hover:opacity-90"
          >
            Share Client Link
          </button>
          <button
            onClick={exportCsv}
            disabled={filtered.length === 0}
            className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)] disabled:opacity-40"
          >
            Export CSV
          </button>
          <button
            onClick={() => window.print()}
            disabled={filtered.length === 0}
            className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)] disabled:opacity-40"
          >
            Print / PDF
          </button>
        </div>
      </div>

      {showSharePanel && (
        <div className="mb-6 p-5 rounded-2xl border border-[var(--border)] bg-[var(--background)] space-y-4">
          <div>
            <h2 className="text-base font-semibold">
              White-Label Shareable Client Links
            </h2>
            <p className="text-xs text-gray-400">
              Create a read-only link for your client using the selected
              platform ({platform}), range ({dateRange}), and currency ({currency}
              ). No login required for your client.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={shareTitle}
              onChange={(e) => setShareTitle(e.target.value)}
              placeholder="Report title (e.g. Acme — Monthly Ads)"
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
            <input
              type="text"
              value={shareAgency}
              onChange={(e) => setShareAgency(e.target.value)}
              placeholder="Your Agency / Brand Name"
              className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm"
            />
            <button
              onClick={handleCreateShare}
              disabled={creatingShare}
              className="px-4 py-2 rounded-lg border border-[var(--border)] text-sm font-medium hover:bg-[var(--muted)] disabled:opacity-50"
            >
              {creatingShare ? "Creating..." : "Generate Share Link"}
            </button>
          </div>

          {sharedReports.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-[var(--border)]">
              {sharedReports.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{r.title}</p>
                    <p className="text-xs text-gray-400">
                      {r.agency_name ? `${r.agency_name} · ` : ""}
                      {r.platform} · {r.date_range} · {r.currency}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleCopyShare(r)}
                      className="px-3 py-1 rounded-lg border border-[var(--border)] text-xs hover:bg-[var(--muted)]"
                    >
                      {copiedId === r.id ? "Copied!" : "Copy Link"}
                    </button>
                    <a
                      href={`/share/${r.token}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1 rounded-lg border border-[var(--border)] text-xs hover:bg-[var(--muted)]"
                    >
                      Open
                    </a>
                    <button
                      onClick={() => handleRevokeShare(r.id)}
                      className="px-3 py-1 rounded-lg border border-red-500/40 text-xs text-red-400 hover:bg-red-500/10"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <FilterBar
          dateRange={dateRange}
          setDateRange={setDateRange}
          platform={platform}
          setPlatform={setPlatform}
        />

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search campaigns..."
          className="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--background)] text-sm mb-6"
        />
      </div>

      {errorMsg && (
        <div className="mb-4 p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-sm text-red-500">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <p className="text-gray-500">Loading report data...</p>
      ) : filtered.length === 0 ? (
        <p className="text-gray-500">
          No campaigns found for the selected filters.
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
              {filtered.map((c) => {
                const ctr =
                  c.impressions > 0 ? (c.clicks / c.impressions) * 100 : 0;
                const cpc = c.clicks > 0 ? c.spend / c.clicks : 0;
                const roas = c.spend > 0 ? c.conversionValue / c.spend : 0;

                return (
                  <tr
                    key={`${c.platform}-${c.id}`}
                    className="hover:bg-[var(--muted)]/40"
                  >
                    <td className="px-4 py-3 font-medium">{c.name}</td>
                    <td className="px-4 py-3 capitalize">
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
                    <td className="px-4 py-3 text-right">{ctr.toFixed(2)}%</td>
                    <td className="px-4 py-3 text-right">
                      {formatMoney(cpc, currency, 2)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {Math.round(c.conversions)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {roas > 0 ? `${roas.toFixed(2)}x` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
