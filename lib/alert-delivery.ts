import { DashboardAlert } from "@/lib/alerts";

type DeliveryOptions = {
  email?: string | null;
  slackWebhookUrl?: string | null;
  alerts: DashboardAlert[];
};

/**
 * Sends triggered dashboard alerts via Resend (email) and/or Slack webhook when configured.
 */
export async function deliverAlerts({
  email,
  slackWebhookUrl,
  alerts,
}: DeliveryOptions): Promise<{ emailSent: boolean; slackSent: boolean }> {
  if (alerts.length === 0) {
    return { emailSent: false, slackSent: false };
  }

  let emailSent = false;
  let slackSent = false;

  const textSummary = alerts
    .map((a) => `• [${a.severity.toUpperCase()}] ${a.title}: ${a.message}`)
    .join("\n");

  const webhook = slackWebhookUrl || process.env.SLACK_ALERT_WEBHOOK_URL;
  if (webhook) {
    try {
      const res = await fetch(webhook, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `*Dashupp Ad Alerts*\n${textSummary}`,
        }),
      });
      slackSent = res.ok;
    } catch {
      slackSent = false;
    }
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey && email) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || "alerts@dashupp.com",
          to: [email],
          subject: `Dashupp: ${alerts.length} ad alert${alerts.length > 1 ? "s" : ""} triggered`,
          text: `Here are your latest Dashupp campaign alerts:\n\n${textSummary}`,
        }),
      });
      emailSent = res.ok;
    } catch {
      emailSent = false;
    }
  }

  return { emailSent, slackSent };
}
