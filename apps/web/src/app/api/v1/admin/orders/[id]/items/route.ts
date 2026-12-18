import { orderEditRequest } from "@dimsum/validation";
import { apiRoute, parseId } from "@/server/http";
import { getAdminOrder } from "@/server/services/admin/orders";
import { editOrderItems } from "@/server/services/orders/edit";

/** Modifica ordine: dishes and quantities of a received or accepted order (after a phone call). */
export const PUT = apiRoute<{ id: string }>(
  {
    auth: "orders:manage",
    rateLimit: { name: "admin-order-edit", limit: 30, windowSeconds: 60, by: "user" },
  },
  async ({ params, body, viewer }) => {
    const orderId = parseId(params.id, "Ordine");
    const input = await body(orderEditRequest);
    await editOrderItems(orderId, { ...input, note: input.note ?? null }, viewer!);
    return getAdminOrder(orderId);
  },
);
