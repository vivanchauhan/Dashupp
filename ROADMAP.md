# Dashupp Roadmap

## Completed
- **Meta (Facebook) Ads** — Live standalone OAuth, ad account picker, daily trend chart, alerts, `7d`/`30d`/`90d`/`max`
- **Google Ads (`v26`)** — Server-side OAuth, token refresh, Explorer Access, customer picker, `7d`/`30d`/`90d`/`max`
- **Unified Multi-Platform Dashboard** — 8-card KPI grid, `All Platforms` dual-line chart, campaign sorting, smart alerts, mobile drawer
- **Reports & Exports** — CSV export, Print/PDF, **White-Label Shareable Client Links (`/share/[token]`)**
- **Settings, Workspaces, Caching, Cron, Billing & Paywall Gating** (`NEXT_PUBLIC_ENABLE_PAYWALL=true`)

## Next: Phase A — Expand Ad Platforms
1. **YouTube Ads** breakout (via existing Google Ads API, `advertising_channel_type = 'VIDEO'`)
2. **LinkedIn Ads** (B2B, real estate, and edtech agencies in India)
3. **Amazon Ads (India)** (D2C brands selling on Amazon.in)

## Next: Phase B — D2C Profit Tab (`/dashboard/profit` inside Dashupp)
Keep `Dashboard` clean for lead-gen agencies; add a dedicated `Profit` tab inside Dashupp for D2C brands:
1. **Shopify** — Real orders, revenue, refunds, Blended ROAS / MER
2. **Shiprocket / Delhivery** — COD vs Prepaid split, RTO rate, reverse shipping costs
3. **Razorpay / Cashfree** — Gateway fees, settled cash, and UPI subscription billing for Dashupp
4. **Google Analytics 4 (GA4)** — Traffic + SEO + Ads in one white-label client portal

## On Hold
- **9 AM WhatsApp Daily Digest** (founders & agency clients)
- **AI Plain-English Summary** ("What changed & what to pause today")

## Indian Market Pricing Strategy
- **Starter:** ₹0/mo (1 workspace, Meta + Google Ads, `7d`/`30d`)
- **Pro:** ₹799–₹999/mo (5 workspaces, `90d` + `All time`, Smart Alerts, digests)
- **Agency:** ₹2,499–₹3,999/mo (unlimited workspaces, white-label client links, automated reports)
