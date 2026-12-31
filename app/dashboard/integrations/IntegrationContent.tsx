"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

export default function IntegrationContent() {
  const [googleConnected, setGoogleConnected] = useState(false);
  const [facebookConnected, setFacebookConnected] = useState(false);
  const [googleCustomers, setGoogleCustomers] = useState<string[]>([]);
  const [selectedGoogleCustomer, setSelectedGoogleCustomer] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);
  const searchParams = useSearchParams();
  const urlError = searchParams.get("error");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const displayedError = errorMsg ?? urlError;

  // HANDLE FACEBOOK OAUTH AFTER REDIRECT
  useEffect(() => {
    const handleFacebookOAuth = async () => {
      const isConnecting = localStorage.getItem("fb_connecting");
      if (!isConnecting) return;

      const { data: sessionData, error: sessionError } =
        await supabase.auth.getSession();

      if (sessionError) {
        console.error("FACEBOOK SESSION ERROR:", sessionError);
        localStorage.removeItem("fb_connecting");
        return;
      }

      const user = sessionData.session?.user;
      const token = sessionData.session?.provider_token;

      console.log("FACEBOOK OAUTH CHECK:", {
        hasUser: !!user,
        hasToken: !!token,
      });

      if (!user || !token) {
        setErrorMsg(
          "Facebook access token was not received. Please reconnect Facebook Ads.",
        );
        localStorage.removeItem("fb_connecting");
        return;
      }

      const res = await fetch("/api/facebook", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          token,
        }),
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

      console.log("FACEBOOK CONNECTED:", result);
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

  const handleSelectGoogleCustomer = async (customerId: string) => {
    setSelectedGoogleCustomer(customerId);
    setSavingCustomer(true);

    try {
      await fetch("/api/google-ads/customers", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ customerId }),
      });
    } finally {
      setSavingCustomer(false);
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

  // CONNECT FACEBOOK
  const connectFacebook = async () => {
    setErrorMsg(null);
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

      <div className="flex flex-wrap items-start gap-4">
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
      </div>
    </div>
  );
}
