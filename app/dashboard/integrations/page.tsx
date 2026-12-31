import { Metadata } from "next";
import { Suspense } from "react";
import IntegrationContent from "./IntegrationContent"; // Your client component

export const metadata: Metadata = {
  title: "Integrations | Dashupp",
  description:
    "Connect, analyze and optimize your Facebook and Google Ads in one clean dashboard.",
};

export default function IntegrationsPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-gray-500">Loading integrations...</div>}>
      <IntegrationContent />
    </Suspense>
  );
}
