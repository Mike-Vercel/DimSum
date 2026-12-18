"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { IN_APP_MARK, inAppBrowser } from "@/lib/traffic";

const SESSION_KEY = "dimsum-visit";
/** Staff, riders and order-tracking links are not visits to count. */
const SKIP = ["/admin", "/rider", "/order", "/dev", "/offline", "/api"];
const skipped = (pathname: string) => SKIP.some((p) => pathname === p || pathname.startsWith(`${p}/`));

function replaceUrl(url: URL) {
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

/**
 * Tells DIMSUM where a visit comes from, once per browsing session (again when a tracked link is
 * opened): short links /ig /tt /qr, the Instagram / TikTok in-app browser, or the referring site.
 */
export function TrafficBeacon() {
  const pathname = usePathname();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (skipped(url.pathname)) return;
    const app = inAppBrowser(navigator.userAgent);
    const utm = url.searchParams.get("utm_source");
    // ?da=instagram arrives when someone opened the in-app page in Chrome / Safari.
    const carried = app ? null : url.searchParams.get(IN_APP_MARK);
    try {
      if (!utm && !carried && sessionStorage.getItem(SESSION_KEY)) return;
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
        utmSource: utm ?? carried,
        utmMedium: utm ? url.searchParams.get("utm_medium") : carried ? "browser" : null,
        utmCampaign: utm ? url.searchParams.get("utm_campaign") : null,
        referrer: document.referrer || null,
      }),
    }).catch(() => undefined);
    // Clean address bar (and no double count if the page is shared or reloaded).
    if (utm || carried) {
      for (const k of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"])
        url.searchParams.delete(k);
      if (carried) url.searchParams.delete(IN_APP_MARK);
      replaceUrl(url);
    }
  }, []);

  // Inside Instagram / TikTok every page keeps ?da=<app>: "Apri in Chrome" then carries the source.
  useEffect(() => {
    const app = inAppBrowser(navigator.userAgent);
    if (!app || skipped(pathname)) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get(IN_APP_MARK) === app) return;
    url.searchParams.set(IN_APP_MARK, app);
    replaceUrl(url);
  }, [pathname]);

  return null;
}
