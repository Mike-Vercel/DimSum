import { z } from "zod";
import { apiRoute, parseId } from "@/server/http";
import { promoteCustomer } from "@/server/services/admin/team";

const promoteInput = z.object({ role: z.enum(["STAFF", "ADMIN", "SUPER_ADMIN"]) });

/** A registered customer joins the team (e.g. the owner as "Titolare"). Titolari only. */
export const POST = apiRoute<{ id: string }>({ auth: "staff:manage" }, async ({ params, body, viewer }) => {
  const { role } = await body(promoteInput);
  await promoteCustomer(parseId(params.id, "Cliente"), role, viewer!);
  return { ok: true as const };
});
