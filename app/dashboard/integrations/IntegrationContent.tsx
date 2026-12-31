"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

type FacebookAdAccount = {
  id: string;
  name: string;
};

export default function IntegrationContent() {
  const [googleConnected, setGoogleConnected] = useState(false);
  const [facebookConnected, setFacebookConnected] = useState(false);
  const [googleCustomers, setGoogleCustomers] = useState<string[]>([]);
  const [selectedGoogleCustomer, setSelectedGoogleCustomer] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);

  const [fbAccounts, setFbAccounts] = useState<FacebookAdAccount[]>([]);
  const [selectedFbAccount, setSelectedFbAccount] = useState("");
  const [savingFbAccount, setSavingFbAccount] = useState(false);

  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");
  const fbFallback = searchParams.get("fb_fallback");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const displayedError = errorMsg ?? urlError;

  // Fallback: handle Supabase Facebook OAuth if FACEBOOK_APP_ID is not configured
  useEffect(() => {
    if (!fbFallback) return;

    const runFallbackOAuth = async () => {
      localStorage.setItem("fb_connecting", "true");
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL || window.location.origin;

      const { error } = await supabase.auth.signInWithOAuth({
        provider: "facebook",
        options: {
          redirectTo: `${appUrl}/auth/callback?next=/dashboard/integrations`,
          scopes: "ads_read ads_management",
        },
      });

      if (error) {
        setErrorMsg(error.message);
        localStorage.removeItem("fb_connecting");
      }
    };

    runFallbackOAuth();
  }, [fbFallback]);

  // HANDLE SUPABASE FACEBOOK OAUTH AFTER FALLBACK REDIRECT
  useEffect(() => {
    const handleFacebookOAuth = async () => {
      const isConnecting = localStorage.getItem("fb_connecting");
      if (!isConnecting) return;

      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) {
        setErrorMsg(sessionError.message);
        localStorage.removeItem("fb_connecting");
        return;
      }

      const user = sessionData.session?.user;
      const token = sessionData.session?.provider_token;

      if (!user || !token) {
        setErrorMsg(
          "Facebook access token was not received. Please reconnect Facebook Ads.",
        );
        localStorage.removeItem("fb_connecting");
        return;
      }

      const res = await fetch("/api/facebook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });

      const result = await res.json();

      if (!res.ok) {
        setErrorMsg(
          result.details || result.error || "Failed to connect Facebook Ads.",
        );
        localStorage.removeItem("fb_connecting");
        return;
      }

      setFacebookConnected(true);
      localStorage.removeItem("fb_connecting");
    };

    handleFacebookOAuth();
  }, []);

  // CHECK EXISTING CONNECTIONS
  useEffect(() => {
    const checkConnections = async () => {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) return;

      const { data, error } = await supabase
        .from("integrations")
        .select("provider, connected")
        .eq("user_id", user.id);

      if (error) {
        console.error("CONNECTION CHECK ERROR:", error);
        return;
      }

      const google = data?.find((i) => i.provider === "google");
      const facebook = data?.find((i) => i.provider === "facebook");

      setGoogleConnected(!!google?.connected);
      setFacebookConnected(!!facebook?.connected);
    };

    checkConnections();
  }, []);

  // LOAD GOOGLE ADS CUSTOMERS WHEN CONNECTED
  useEffect(() => {
    if (!googleConnected) return;

    const loadGoogleCustomers = async () => {
      const res = await fetch("/api/google-ads/customers");
      if (!res.ok) return;

      const data = await res.json();
      setGoogleCustomers(data.customerIds ?? []);
      setSelectedGoogleCustomer(data.selectedCustomerId ?? "");
    };

    loadGoogleCustomers();
  }, [googleConnected]);

  // LOAD FACEBOOK AD ACCOUNTS WHEN CONNECTED
  useEffect(() => {
    if (!facebookConnected) return;

    const loadFbAccounts = async () => {
      const res = await fetch("/api/facebook/accounts");
      if (!res.ok) return;

      const data = await res.json();
      setFbAccounts(data.accounts ?? []);
      setSelectedFbAccount(data.selectedAccountId ?? "");
    };

    loadFbAccounts();
  }, [facebookConnected]);

  const handleSelectGoogleCustomer = async (customerId: string) => {
    setSelectedGoogleCustomer(customerId);
    setSavingCustomer(true);

    try {
      await fetch("/api/google-ads/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ customerId }),
      });
    } finally {
      setSavingCustomer(false);
    }
  };

  const handleSelectFbAccount = async (adAccountId: string) => {
    setSelectedFbAccount(adAccountId);
    setSavingFbAccount(true);

    try {
      await fetch("/api/facebook/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adAccountId }),
      });
    } finally {
      setSavingFbAccount(false);
    }
  };

  // CONNECT GOOGLE
  const connectGoogle = async () => {
    const { data } = await supabase.auth.getUser();
    const user = data.user;
    if (!user) return;

    const authUrl =
      `https://accounts.google.com/o/oauth2/v2/auth?` +
      `client_id=${process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID}` +
      `&redirect_uri=${process.env.NEXT_PUBLIC_GOOGLE_REDIRECT_URI}` +
      `&response_type=code` +
      `&scope=https://www.googleapis.com/auth/adwords` +
      `&access_type=offline` +
      `&prompt=consent select_account` +
      `&state=${user.id}`;

    window.open(authUrl, "_self");
  };

  // CONNECT FACEBOOK (uses standalone OAuth route so Dashupp login is never replaced)
  const connectFacebook = () => {
    setErrorMsg(null);
    window.location.assign("/api/facebook/oauth");
  };

  const disconnectGoogle = async () => {
    const res = await fetch("/api/google-ads/disconnect", {
      method: "POST",
    });

    if (res.ok) {
      setGoogleConnected(false);
      setGoogleCustomers([]);
      setSelectedGoogleCustomer("");
    }
  };

  const disconnectFacebook = async () => {
    const res = await fetch("/api/facebook/disconnect", {
      method: "POST",
    });

    if (res.ok) {
      setFacebookConnected(false);
      setFbAccounts([]);
      setSelectedFbAccount("");
    }
  };

  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-bold">Integrations</h1>

      {displayedError && (
        <div className="mb-6 p-4 rounded-xl border border-red-500/40 bg-red-500/10 text-sm text-red-400">
          {displayedError}
        </div>
      )}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex flex-col gap-3">
          {googleConnected ? (
            <button
              className="rounded-lg border border-[var(--border)] p-3 hover:bg-[var(--muted)]"
              onClick={disconnectGoogle}
            >
              Disconnect Google
            </button>
          ) : (
            <button
              className="rounded-lg border border-[var(--border)] p-3 hover:bg-[var(--muted)]"
              onClick={connectGoogle}
            >
              Connect Google
            </button>
          )}

          {googleConnected && googleCustomers.length > 0 && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="google-customer-select"
                className="text-xs text-gray-400"
              >
                Google Ads Account
              </label>
              <select
                id="google-customer-select"
                value={selectedGoogleCustomer}
                disabled={savingCustomer}
                onChange={(e) => handleSelectGoogleCustomer(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
              >
                {googleCustomers.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          {facebookConnected ? (
            <button
              className="rounded-lg border border-[var(--border)] p-3 hover:bg-[var(--muted)]"
              onClick={disconnectFacebook}
            >
              Disconnect Facebook
            </button>
          ) : (
            <button
              className="rounded-lg border border-[var(--border)] p-3 hover:bg-[var(--muted)]"
              onClick={connectFacebook}
            >
              Connect Facebook
            </button>
          )}

          {facebookConnected && fbAccounts.length > 0 && (
            <div className="flex flex-col gap-1">
              <label
                htmlFor="fb-account-select"
                className="text-xs text-gray-400"
              >
                Meta Ad Account
              </label>
              <select
                id="fb-account-select"
                value={selectedFbAccount}
                disabled={savingFbAccount}
                onChange={(e) => handleSelectFbAccount(e.target.value)}
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
              >
                {fbAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.id})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
