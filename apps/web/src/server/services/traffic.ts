import "server-only";
import { cookies } from "next/headers";
import { BOT_UA, classifyVisit, deviceOf, slug } from "@/lib/traffic";
import { db } from "../db";
import { env, siteOrigins } from "../env";

/** Random id of the browser, to count distinct visitors. No personal data. */
export const VISITOR_COOKIE = "dimsum.vid";
/** Last source that was not "direct" (`instagram|campagna`), so the order can be attributed. */
export const SOURCE_COOKIE = "dimsum.src";
const VISITOR_MAX_AGE = 60 * 60 * 24 * 180;
const SOURCE_MAX_AGE = 60 * 60 * 24 * 30;

const validId = (v: string | undefined) => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null);

export interface VisitInput {
  path: string;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  referrer?: string | null;
}

/** One landing on the public site: saves the visit and refreshes the attribution cookies. */
export async function recordVisit(
  input: VisitInput,
  userAgent: string | null,
): Promise<{ recorded: boolean }> {
  const ua = userAgent ?? "";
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
    },
  });
  return { recorded: true };
}

export interface Attribution {
  trafficSource: string;
  trafficCampaign: string | null;
  visitorId: string | null;
}

/** Source saved on the order: the last tracked one in the last 30 days, else "direct". */
export async function readAttribution(): Promise<Attribution> {
  const jar = await cookies();
  const [source, campaign] = (jar.get(SOURCE_COOKIE)?.value ?? "").split("|");
  return {
    trafficSource: slug(source) ?? "direct",
    trafficCampaign: slug(campaign, 60),
    visitorId: validId(jar.get(VISITOR_COOKIE)?.value),
  };
}
