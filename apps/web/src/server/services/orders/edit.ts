import "server-only";
import { computeTotals, evaluateCoupon, formatEuro } from "@dimsum/domain";
import type { OrderStatus } from "@dimsum/types";
import { audit } from "../../audit";
import type { Viewer } from "../../auth/session";
import { runAfter } from "../../background";
import { db, type Prisma } from "../../db";
import { AppError, notFound } from "../../errors";
import { publish, type Channel } from "../../realtime/bus";
import { setAvailability } from "../admin/catalog";
import { toRule } from "../coupons";
import { notifyCustomer } from "../notifications";
import { nudgeAgents, queueModifiedOrder } from "../printing/queue";
import { quoteCart } from "../quote";
import { loadRestaurantConfig } from "../restaurant";

/** Received (still to accept) or accepted and not ready yet: the dishes can still change. */
export const EDITABLE_STATUSES: readonly OrderStatus[] = ["RECEIVED", "CONFIRMED", "PREPARING"];

export interface EditOrderInput {
  /** Every dish already in the order, with its new quantity (0 = removed). */
  keep: { itemId: string; quantity: number }[];
  /** Dishes added (usually the replacement agreed on the phone). */
  add: {
    productId: string;
    variantId: string | null;
    quantity: number;
    modifiers: { modifierId: string; quantity: number }[];
    notes: string | null;
  }[];
  /** Products to mark as sold out at the same time (the dish that was missing). */
  soldOut: string[];
  /** Why, e.g. "Ravioli finiti, sentito il cliente". Shown to the customer and on the ticket. */
  note: string | null;
  /** updatedAt the staff saw: the order must not have changed meanwhile. */
  expectedUpdatedAt: string;
}

const label = (name: string, variant: string | null) => (variant ? `${name} (${variant})` : name);

/**
 * Changes the dishes of an order after a phone call: removes or reduces dishes, adds replacements.
 * - Dishes already in the order keep the price the customer saw.
 * - Added dishes are priced like at checkout, and must be available now.
 * - Promotion, VAT and the amount to collect are recalculated.
 * - The delivery and service fees stay the same.
 * - Stations that already printed the order get an "ORDINE MODIFICATO" ticket.
 */
export async function editOrderItems(orderId: string, input: EditOrderInput, actor: Viewer) {
  const now = new Date();
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: {
      items: { orderBy: { position: "asc" }, include: { product: { select: { categoryId: true } } } },
      coupon: true,
    },
  });
  if (!order) throw notFound("Ordine");
  if (!EDITABLE_STATUSES.includes(order.status as OrderStatus))
    throw new AppError(
      "CONFLICT",
      "Questo ordine non si può più modificare: è già pronto, in consegna o chiuso.",
    );
  if (order.updatedAt.toISOString() !== input.expectedUpdatedAt)
    throw new AppError("CONFLICT", "L'ordine è cambiato nel frattempo: riapri la modifica e controlla.");

  const keep = new Map(input.keep.map((k) => [k.itemId, k.quantity]));
  if (keep.size !== order.items.length || order.items.some((i) => !keep.has(i.id)))
    throw new AppError("CONFLICT", "L'ordine è cambiato nel frattempo: riapri la modifica e controlla.");

  // Replacements: same pricing and availability rules as the checkout.
  const config = await loadRestaurantConfig();
  const quote = input.add.length
    ? await quoteCart(
        {
          lines: input.add.map((a) => ({
            lineId: crypto.randomUUID(),
            productId: a.productId,
            variantId: a.variantId,
            quantity: a.quantity,
            modifiers: a.modifiers,
            notes: a.notes,
          })),
          fulfillmentType: order.fulfillmentType,
          delivery: null,
          couponCode: null,
          tipCents: 0,
          scheduledFor: null,
        },
        { config, now, customer: { userId: order.userId, email: order.customerEmail } },
      )
    : null;
  const lineIssue = quote?.dto.issues.find((i) =>
    ["REMOVED", "UNAVAILABLE", "INVALID_VARIANT", "INVALID_MODIFIERS", "MODIFIER_UNAVAILABLE"].includes(
      i.code,
    ),
  );
  if (lineIssue) throw new AppError("CONFLICT", lineIssue.message);
  const added = quote?.lines ?? [];

  const kept = order.items
    .map((i) => ({ item: i, quantity: keep.get(i.id) ?? 0 }))
    .filter((k) => k.quantity > 0);
  if (kept.length + added.length === 0)
    throw new AppError(
      "BAD_REQUEST",
      "L'ordine deve avere almeno un prodotto: se non resta niente, annullalo.",
    );

  // What changed, in words: on the ticket, in the history and in the customer's notification.
  const changes: string[] = [];
  const categories = new Set<string>();
  for (const i of order.items) {
    const q = keep.get(i.id) ?? 0;
    if (q === i.quantity) continue;
    if (i.product?.categoryId) categories.add(i.product.categoryId);
    changes.push(
      q === 0
        ? `- ${i.quantity}x ${label(i.name, i.variantName)}`
        : `${label(i.name, i.variantName)}: ${i.quantity} -> ${q}`,
    );
  }
  for (const a of added) {
    categories.add(a.categoryId);
    changes.push(`+ ${a.quantity}x ${label(a.name, a.variantName)}`);
  }
  if (changes.length === 0) throw new AppError("BAD_REQUEST", "Non hai cambiato niente.");

  const lines = [
    ...kept.map(({ item, quantity }) => ({
      productId: item.productId,
      categoryId: item.product?.categoryId ?? "",
      lineTotalCents: item.unitPriceCents * quantity,
      vatRateBps: item.vatRateBps,
      excludedFromDiscounts: item.excludedFromDiscounts,
    })),
    ...added.map((a) => ({
      productId: a.productId,
      categoryId: a.categoryId,
      lineTotalCents: a.lineTotalCents,
      vatRateBps: a.vatRateBps,
      excludedFromDiscounts: a.excludedFromDiscounts,
    })),
  ];

  // Promotion of the order, recalculated on the new dishes (if it no longer applies, the discount
  // already granted stays: the change was the restaurant's, not the customer's).
  let itemsDiscount = 0;
  let deliveryDiscount = 0;
  if (order.coupon) {
    const evaluation = evaluateCoupon(toRule(order.coupon), {
      now: order.placedAt,
      fulfillmentType: order.fulfillmentType,
      deliveryFeeCents: order.deliveryFeeCents,
      lines: lines.map((l) => ({
        productId: l.productId ?? "",
        categoryId: l.categoryId,
        lineTotalCents: l.lineTotalCents,
        excludedFromDiscounts: l.excludedFromDiscounts,
      })),
      // Usage limits were checked when the order was placed.
      customer: { userId: order.userId, previousOrders: 0, redemptionsOfCoupon: 0 },
    });
    if (evaluation.ok) {
      itemsDiscount = evaluation.itemsDiscountCents;
      deliveryDiscount = evaluation.deliveryDiscountCents;
    } else {
      itemsDiscount = order.discountCents;
    }
  }
  const totals = computeTotals({
    lines: lines.map((l) => ({
      lineTotalCents: l.lineTotalCents,
      vatRateBps: l.vatRateBps,
      discountEligible: !l.excludedFromDiscounts,
    })),
    itemsDiscountCents: itemsDiscount,
    deliveryFeeCents: order.deliveryFeeCents,
    deliveryDiscountCents: deliveryDiscount,
    deliveryVatRateBps: config.deliveryFeeVatRateBps,
    serviceFeeCents: order.serviceFeeCents,
    serviceFeeVatRateBps: config.serviceFeeVatRateBps,
    tipCents: order.tipCents,
  });
  // Per-line share of the items discount (VAT reports, partial refunds), as at checkout.
  const eligibleBase = lines.reduce((s, l) => s + (l.excludedFromDiscounts ? 0 : l.lineTotalCents), 0);
  const itemsDiscountApplied = Math.min(itemsDiscount, eligibleBase);
  let left = itemsDiscountApplied;
  const eligibleIdx = lines.flatMap((l, i) => (l.excludedFromDiscounts ? [] : [i]));
  const shares = lines.map(() => 0);
  eligibleIdx.forEach((idx, n) => {
    const share =
      n === eligibleIdx.length - 1
        ? left
        : Math.floor((itemsDiscountApplied * lines[idx]!.lineTotalCents) / Math.max(1, eligibleBase));
    shares[idx] = share;
    left -= share;
  });

  const summary = changes.join(", ");
  const result = await db.$transaction(async (tx) => {
    // Nobody else changed it between the checks above and now.
    const claimed = await tx.order.updateMany({
      where: { id: order.id, updatedAt: order.updatedAt, status: { in: [...EDITABLE_STATUSES] } },
      data: {
        subtotalCents: totals.subtotalCents,
        discountCents: totals.discountCents,
        taxCents: totals.taxCents,
        totalCents: totals.totalCents,
        vatBreakdown: totals.vatBreakdown as unknown as Prisma.InputJsonValue,
      },
    });
    if (claimed.count !== 1)
      throw new AppError("CONFLICT", "L'ordine è cambiato nel frattempo: riapri la modifica e controlla.");

    const removed = order.items.filter((i) => (keep.get(i.id) ?? 0) === 0).map((i) => i.id);
    if (removed.length) await tx.orderItem.deleteMany({ where: { id: { in: removed } } });
    let position = 0;
    for (const [n, { item, quantity }] of kept.entries()) {
      await tx.orderItem.update({
        where: { id: item.id },
        data: {
          quantity,
          lineTotalCents: item.unitPriceCents * quantity,
          discountCents: shares[n] ?? 0,
          position: position++,
        },
      });
    }
    for (const [n, a] of added.entries()) {
      await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId: a.productId,
          variantId: a.variantId,
          name: a.name,
          nameZh: a.nameZh,
          posCode: a.posCode,
          variantName: a.variantName,
          quantity: a.quantity,
          unitPriceCents: a.unitPriceCents,
          lineTotalCents: a.lineTotalCents,
          vatRateBps: a.vatRateBps,
          discountCents: shares[kept.length + n] ?? 0,
          excludedFromDiscounts: a.excludedFromDiscounts,
          notes: a.notes,
          allergens: a.allergens,
          position: position++,
          modifiers: {
            create: a.modifiers.map((m) => ({
              modifierId: m.modifierId,
              groupName: m.groupName,
              name: m.name,
              quantity: m.quantity,
              unitPriceCents: m.unitPriceCents,
            })),
          },
        },
      });
    }
    if (order.couponId)
      await tx.couponRedemption.updateMany({
        where: { orderId: order.id },
        data: { discountCents: totals.discountCents },
      });
    // Cash or card on delivery: the amount to collect follows the new total.
    await tx.payment.updateMany({
      where: { orderId: order.id, status: { in: ["PENDING", "REQUIRES_ACTION", "PROCESSING"] } },
      data: { amountCents: totals.totalCents },
    });
    const history = await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        status: order.status,
        command: "EDIT_ITEMS",
        actorType: "staff",
        actorUserId: actor.userId,
        note: input.note,
        metadata: { changes, totalBefore: order.totalCents, totalAfter: totals.totalCents },
      },
    });
    await audit(
      {
        actor,
        action: "order.edit_items",
        entityType: "Order",
        entityId: order.id,
        before: { totalCents: order.totalCents },
        after: { totalCents: totals.totalCents, changes, note: input.note },
      },
      tx,
    );
    // Accepted orders were (or are being) printed: the stations get the corrected comanda.
    const printAgents = order.confirmedAt
      ? await queueModifiedOrder(tx, order.id, history.id, categories)
      : [];
    const updated = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: {
        publicId: true,
        status: true,
        updatedAt: true,
        totalCents: true,
        delivery: { select: { riderId: true } },
      },
    });
    return { updated, printAgents };
  });

  const { updated, printAgents } = result;
  const channels: Channel[] = [`order:${updated.publicId}`, "kitchen", "riders"];
  if (updated.delivery?.riderId) channels.push(`rider:${updated.delivery.riderId}`);
  await publish(channels, {
    type: "order.updated",
    orderId: order.id,
    publicId: updated.publicId,
    status: updated.status,
    updatedAt: updated.updatedAt.toISOString(),
  });
  if (printAgents.length) await nudgeAgents(printAgents, order.id);
  if (input.soldOut.length) await setAvailability(input.soldOut, { isAvailable: false, until: null }, actor);
  runAfter(() =>
    notifyCustomer(order.id, "ORDER_UPDATED", {
      reason: `${summary}. Nuovo totale ${formatEuro(updated.totalCents)}.`,
    }),
  );
  return { totalCents: updated.totalCents, changes };
}
