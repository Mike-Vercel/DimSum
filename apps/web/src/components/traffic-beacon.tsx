"use client";

import { useEffect } from "react";

const SESSION_KEY = "dimsum-visit";
/** Staff, riders and order-tracking links are not visits to count. */
const SKIP = ["/admin", "/rider", "/order", "/dev", "/offline", "/api"];

/**
 * Tells DIMSUM where a visit comes from, once per browsing session (again when a tracked link is
 * opened): short links /ig /tt /qr, the Instagram / TikTok in-app browser, or the referring site.
 */
export function TrafficBeacon() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (SKIP.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return;
    const utmSource = url.searchParams.get("utm_source");
    try {
      if (!utmSource && sessionStorage.getItem(SESSION_KEY)) return;
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* storage disabled: count it anyway */
    }
    void fetch("/api/v1/visits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      keepalive: true,
      body: JSON.stringify({
        path: url.pathname,
        utmSource,
        utmMedium: url.searchParams.get("utm_medium"),
        utmCampaign: url.searchParams.get("utm_campaign"),
        referrer: document.referrer || null,
      }),
    }).catch(() => undefined);
    if (utmSource) {
      // Clean address bar (and no double count if the page is shared or reloaded).
      for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"])
        url.searchParams.delete(k);
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);
  return null;
}
