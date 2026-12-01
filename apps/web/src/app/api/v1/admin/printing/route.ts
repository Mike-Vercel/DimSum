import { apiRoute } from "@/server/http";
import { getPrintingOverview } from "@/server/services/printing/admin";

export const GET = apiRoute({ auth: "printing:manage" }, () => getPrintingOverview());
