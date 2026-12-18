/**
 * Where visitors come from: tracked short links (/ig, /tt, /qr → UTM), the in-app browsers of
 * Instagram / TikTok / Facebook, and the referring site. Pure: shared by the visit endpoint, the
 * statistics and the tests.
 */

export const SOURCE_LABELS: Record<string, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  qr: "Locandina (QR)",
  facebook: "Facebook",
  google: "Google",
  whatsapp: "WhatsApp",
  other: "Altri siti",
  direct: "Diretto",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source.charAt(0).toUpperCase() + source.slice(1);
}

/** Short links printed or put in the bios. `/ig/<campagna>` etc. add a campaign name. */
export const TRACKED_LINKS = [
  { path: "/ig", source: "instagram", where: "Link nella bio di Instagram" },
  { path: "/tt", source: "tiktok", where: "Link nella bio di TikTok" },
  { path: "/qr", source: "qr", where: "QR code della locandina" },
] as const;

const ALIASES: Record<string, string> = {
  ig: "instagram",
  insta: "instagram",
  tt: "tiktok",
  fb: "facebook",
  locandina: "qr",
  poster: "qr",
  volantino: "qr",
  wa: "whatsapp",
};

/** Crawlers and link previews: they do not run the page script, but never count them anyway. */
export const BOT_UA =
  /bot\b|bot\/|crawl|spider|slurp|preview|facebookexternalhit|bytespider|headless|lighthouse|pingdom/i;

/** Lower-case slug (a-z, 0-9, - and _), or null when empty. */
export function slug(value: string | null | undefined, max = 40): string | null {
  const s = (value ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max);
  return s || null;
}

/** The app whose built-in browser opened the page (people tapping the link in the bio). */
export function inAppBrowser(userAgent: string): string | null {
  if (/Instagram/i.test(userAgent)) return "instagram";
  if (/musical_ly|BytedanceWebview|TikTok|trill_/i.test(userAgent)) return "tiktok";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(userAgent)) return "facebook";
  return null;
}

/** Operating system, to recognise the same phone when the order comes from another browser. */
export function platformOf(userAgent: string): "ios" | "android" | "windows" | "mac" | "linux" | "other" {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  if (/Windows/i.test(userAgent)) return "windows";
  if (/Macintosh|Mac OS X/i.test(userAgent)) return "mac";
  if (/Linux|CrOS/i.test(userAgent)) return "linux";
  return "other";
}

/** The four boxes of Statistiche: everything that is not poster, Instagram or TikTok is "Sito web". */
export const TRAFFIC_GROUPS = ["qr", "instagram", "tiktok", "web"] as const;
export type TrafficGroup = (typeof TRAFFIC_GROUPS)[number];
export function groupOf(source: string): TrafficGroup {
  return source === "qr" || source === "instagram" || source === "tiktok" ? source : "web";
}

/** Address mark kept inside the Instagram / TikTok browser, so "Apri in Chrome" keeps the source. */
export const IN_APP_MARK = "da";

export function deviceOf(userAgent: string): "mobile" | "tablet" | "desktop" {
  if (/iPad|Tablet/i.test(userAgent) || (/Android/i.test(userAgent) && !/Mobile/i.test(userAgent)))
    return "tablet";
  if (/Mobi|iPhone|iPod/i.test(userAgent)) return "mobile";
  return "desktop";
}

function referrerSource(host: string): string {
  const h = host.replace(/^www\./, "");
  if (/(^|\.)instagram\.com$/.test(h)) return "instagram";
  if (/(^|\.)tiktok\.com$/.test(h)) return "tiktok";
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me)$/.test(h)) return "facebook";
  if (/(^|\.)google\.[a-z.]+$/.test(h) || h.includes("googlequicksearchbox")) return "google";
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(h)) return "whatsapp";
  return "other";
}

export interface Landing {
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrer?: string | null;
  userAgent: string;
  /** Hosts of this site (main domain and aliases): a referrer from here is not a source. */
  ownHosts: string[];
}

export interface Classified {
  source: string;
  medium: string | null;
  campaign: string | null;
  referrerHost: string | null;
  inApp: string | null;
}

/** UTM first (our own links), then the in-app browser, then the referring site, else direct. */
export function classifyVisit(l: Landing): Classified {
  const inApp = inAppBrowser(l.userAgent);
  let referrerHost: string | null = null;
  try {
    if (l.referrer) referrerHost = new URL(l.referrer).hostname.toLowerCase() || null;
  } catch {
    referrerHost = null;
  }
  if (referrerHost && l.ownHosts.includes(referrerHost)) referrerHost = null;
  const utm = slug(l.utmSource);
  if (utm)
    return {
      source: ALIASES[utm] ?? utm,
      medium: slug(l.utmMedium),
      campaign: slug(l.utmCampaign, 60),
      referrerHost,
      inApp,
    };
  if (inApp) return { source: inApp, medium: "app", campaign: null, referrerHost, inApp };
  if (referrerHost)
    return { source: referrerSource(referrerHost), medium: "referral", campaign: null, referrerHost, inApp };
  return { source: "direct", medium: null, campaign: null, referrerHost: null, inApp: null };
}
