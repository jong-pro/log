"use client";

import { Analytics } from "@vercel/analytics/next";

/** Vercel Web Analytics (D-071): cookieless, aggregate page views. Query strings are dropped before sending. */
export function SiteAnalytics() {
  return <Analytics beforeSend={(e) => ({ ...e, url: e.url.split("?")[0]! })} />;
}
