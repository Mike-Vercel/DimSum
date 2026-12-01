import { apiRoute, parseId } from "@/server/http";
import { printTestPage } from "@/server/services/printing/admin";

export const POST = apiRoute<{ id: string }>(
  { auth: "printing:manage", rateLimit: { name: "print-test", limit: 20, windowSeconds: 60, by: "user" } },
  async ({ params, viewer }) => printTestPage(parseId(params.id, "Stampante"), viewer!),
);
