import { z } from "zod";
import { apiRoute } from "@/server/http";
import { getPrinterCheck, requestPrinterCheck } from "@/server/services/printing/admin";

const query = z.object({ since: z.iso.datetime() });

/** "Controllo stampanti…" when the back office opens: asks the print computers to check now. */
export const POST = apiRoute(
  { auth: "orders:read", rateLimit: { name: "printer-check", limit: 20, windowSeconds: 60, by: "user" } },
  () => requestPrinterCheck(),
);

/** The result so far (asked again every second until every print computer has answered). */
export const GET = apiRoute({ auth: "orders:read" }, async ({ query: q }) => {
  const { since } = q(query);
  return getPrinterCheck(new Date(since));
});
