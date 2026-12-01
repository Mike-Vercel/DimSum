import { z } from "zod";
import { apiRoute, parseId } from "@/server/http";
import { previewPrinter } from "@/server/services/printing/admin";

const query = z.object({ orderId: z.uuid().optional() });

/** What this printer prints for an order (the latest one by default), as plain text. */
export const GET = apiRoute<{ id: string }>({ auth: "printing:manage" }, async ({ params, query: q }) => {
  const { orderId } = q(query);
  return previewPrinter(parseId(params.id, "Stampante"), orderId ?? null);
});
