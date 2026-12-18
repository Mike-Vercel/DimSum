import { z } from "zod";
import { apiRoute } from "@/server/http";
import { clientIp } from "@/server/security";
import { recordVisit } from "@/server/services/traffic";

const text = (max: number) => z.string().max(max).nullish();
const visit = z.object({
  path: z.string().max(300),
  utmSource: text(100),
  utmMedium: text(100),
  utmCampaign: text(100),
  referrer: text(1000),
});

/** First page of a visit to the public site: where the person came from (for the statistics). */
export const POST = apiRoute(
  { auth: "public", rateLimit: { name: "visits", limit: 30, windowSeconds: 60 }, maxBodyBytes: 4 * 1024 },
  async ({ req, body }) =>
    recordVisit(await body(visit), { userAgent: req.headers.get("user-agent"), ip: clientIp(req.headers) }),
);
