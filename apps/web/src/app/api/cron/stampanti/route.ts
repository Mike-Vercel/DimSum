import { assertCronRequest } from "@/server/cron";
import { apiRoute } from "@/server/http";
import { checkPrintAgents } from "@/server/services/printing/watchdog";

/** Every 5 minutes (daytime): owners are told when the restaurant's print computer stops answering. */
export const maxDuration = 60;

export const GET = apiRoute({ auth: "public" }, async ({ req }) => {
  assertCronRequest(req.headers);
  return checkPrintAgents(new Date());
});
