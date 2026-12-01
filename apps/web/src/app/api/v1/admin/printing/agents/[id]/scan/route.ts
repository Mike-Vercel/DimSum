import { apiRoute, parseId } from "@/server/http";
import { scanForPrinters } from "@/server/services/printing/admin";

/** Search the restaurant network for printers from this print computer. */
export const POST = apiRoute<{ id: string }>(
  { auth: "printing:manage", rateLimit: { name: "print-scan", limit: 10, windowSeconds: 60, by: "user" } },
  async ({ params, viewer }) => {
    await scanForPrinters(parseId(params.id, "Computer"), viewer!);
    return { ok: true as const };
  },
);
