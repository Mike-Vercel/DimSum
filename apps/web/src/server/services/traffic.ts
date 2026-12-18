import "server-only";
import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { BOT_UA, classifyVisit, deviceOf, platformOf, slug } from "@/lib/traffic";
import { db } from "../db";
import { env, siteOrigins } from "../env";

/** Random id of the browser, to count distinct visitors. No personal data. */
export const VISITOR_COOKIE = "dimsum.vid";
/** Last source that was not "direct" (`instagram|campagna`), so the order can be attributed. */
export const SOURCE_COOKIE = "dimsum.src";
const VISITOR_MAX_AGE = 60 * 60 * 24 * 180;
const SOURCE_MAX_AGE = 60 * 60 * 24 * 30;
/** How far back an order without cookie looks for a visit of the same phone (hashed IP + system). */
export const MATCH_DAYS = 3;

const validId = (v: string | undefined) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

/** Not reversible without the server secret; erased from the visits after MATCH_DAYS. */
function hashIp(ip: string): string | null {
  if (!ip || ip === "0.0.0.0") return null;
  return createHmac("sha256", env().BETTER_AUTH_SECRET)
    .update(`visit-ip:${ip}`)
    .digest("base64url")
    .slice(0, 24);
}

export interface VisitInput {
  path: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrer?: string | null;
}

export interface Client {
  userAgent: string | null;
  ip: string;
}

/** One landing on the public site: saves the visit and refreshes the attribution cookies. */
export async function recordVisit(input: VisitInput, client: Client): Promise<{ recorded: boolean }> {
  const ua = client.userAgent ?? "";
  if (!ua || BOT_UA.test(ua)) return { recorded: false };
  const jar = await cookies();
  const visitorId = validId(jar.get(VISITOR_COOKIE)?.value) ?? crypto.randomUUID();
  const ownHosts = siteOrigins().map((o) => new URL(o).hostname);
  const c = classifyVisit({ ...input, userAgent: ua, ownHosts });
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env().NODE_ENV === "production",
    path: "/",
  };
  jar.set(VISITOR_COOKIE, visitorId, { ...options, maxAge: VISITOR_MAX_AGE });
  // A later direct visit keeps the source that brought the person here.
  if (c.source !== "direct")
    jar.set(SOURCE_COOKIE, `${c.source}|${c.campaign ?? ""}`, { ...options, maxAge: SOURCE_MAX_AGE });
  await db.siteVisit.create({
    data: {
      visitorId,
      source: c.source,
      medium: c.medium,
      campaign: c.campaign,
      referrerHost: c.referrerHost?.slice(0, 120) ?? null,
      inApp: c.inApp,
      landingPath: input.path.slice(0, 200) || "/",
      device: deviceOf(ua),
      platform: platformOf(ua),
      ipHash: c.source !== "direct" ? hashIp(client.ip) : null,
    },
  });
  return { recorded: true };
}

export interface Attribution {
  trafficSource: string;
  trafficCampaign: string | null;
  visitorId: string | null;
}

/**
 * Source saved on the order:
 * 1. the cookie of this browser (last tracked source in the last 30 days);
 * 2. otherwise a tracked visit of the same phone in the last MATCH_DAYS days. It must come from
 *    the same network (hashed IP) and the same system. Typical case: the link is opened inside
 *    Instagram or TikTok, and the order is placed later from Chrome or Safari;
 * 3. otherwise "direct", which shows as "Sito web".
 */
export async function resolveAttribution(client: Client, now = new Date()): Promise<Attribution> {
  const jar = await cookies();
  const visitorId = validId(jar.get(VISITOR_COOKIE)?.value);
  const [source, campaign] = (jar.get(SOURCE_COOKIE)?.value ?? "").split("|");
  const fromCookie = slug(source);
  if (fromCookie) return { trafficSource: fromCookie, trafficCampaign: slug(campaign, 60), visitorId };
  const ipHash = hashIp(client.ip);
  if (ipHash && client.userAgent) {
    const match = await db.siteVisit.findFirst({
      where: {
        ipHash,
        platform: platformOf(client.userAgent),
        source: { not: "direct" },
        createdAt: { gte: new Date(now.getTime() - MATCH_DAYS * 86_400_000) },
      },
      orderBy: { createdAt: "desc" },
      select: { source: true, campaign: true },
    });
    if (match) return { trafficSource: match.source, trafficCampaign: match.campaign, visitorId };
  }
  return { trafficSource: "direct", trafficCampaign: null, visitorId };
}
