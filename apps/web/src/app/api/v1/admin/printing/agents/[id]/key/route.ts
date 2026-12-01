import { apiRoute, parseId } from "@/server/http";
import { renewPrintAgentKey } from "@/server/services/printing/admin";

/** New key for a print computer: the previous one stops working immediately. */
export const POST = apiRoute<{ id: string }>({ auth: "printing:manage" }, async ({ params, viewer }) =>
  renewPrintAgentKey(parseId(params.id, "Computer"), viewer!),
);
