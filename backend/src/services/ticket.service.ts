import {
  BOOKING_WINDOW_DAYS,
  checkInEndedOn,
  clockOf,
  eventDaysSelect,
  hasSlotStarted,
  isTicketOver,
  laosToday,
  lastBookableDay,
} from "./booking-window.service.ts";
import { randomInt } from "node:crypto";
import { db } from "../config/database.ts";
import { env } from "../config/env.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { activeAdminUids, createNotification } from "./notification.service.ts";
import { alertAdmins } from "./admin-alert.service.ts";
import { bookingBlockReason, readBookingOverrides } from "./booking-overrides.service.ts";
import { getOrCreateUser } from "./user.service.ts";
import { guestAnswers, saleBoundary, validateAttendees } from "./event-registration.ts";
import type { PaymentCheckoutMethod } from "./payment-provider.ts";
import { paymentService } from "./payment.service.ts";
import { releaseOrderStock } from "./order-reservation.ts";
import type { Prisma } from "../lib/prisma.ts";
export interface CreateOrderInput {
  uid: string;
  email?: string;
  eventId: string;
  tierId: string;
  tierName?: string;
  quantity: number;
  selectedDate?: string;
  selectedTime?: string;
  paymentTxnId?: string;
  paymentMethod?: PaymentCheckoutMethod;
  freeOnly?: boolean;
  couponCode?: string;
  attendees?: Array<{
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    customAnswers?: Record<string, string | string[]>;
  }>;
}
/** "PSK" and 8 digits: short enough to read out or type at the gate. Older orders have 12 digits. */
export async function newOrderNumber(
  tx: Pick<Prisma.TransactionClient, "order">,
  draw = () => randomInt(10_000_000, 100_000_000),
): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const orderNumber = `PSK${draw()}`;
    const taken = await tx.order.findUnique({ where: { orderNumber }, select: { id: true } });
    if (!taken) return orderNumber;
  }
  throw new HttpError(503, "Could not create the order. Please try again");
}

export async function listOrders(uid: string) {
  const orders = await db.order.findMany({
    where: { user: { authId: uid } },
    orderBy: { createdAt: "desc" },
    include: {
      items: true,
      event: {
        select: { ...eventDaysSelect, privateDetails: { select: { attendeeQuestions: true } } },
      },
      payments: {
        orderBy: { createdAt: "desc" },
        include: {
          refunds: {
            orderBy: { createdAt: "desc" },
          },
        },
      },
    },
  });
  return orders.map(({ event, ...order }) => ({
    ...order,
    items: order.items.map(({ customAnswers, ...item }) => ({
      ...item,
      answers: guestAnswers(customAnswers, event.privateDetails?.attendeeQuestions),
    })),
    isOver: isTicketOver({ ...order, event }),
  }));
}

/** Buyers can ask for a refund until 48 hours before their event starts. */
export const REFUND_CUTOFF_MS = 48 * 60 * 60 * 1000;

/**
 * When the order's event (or booked session) starts, read in Asia/Vientiane. A missing
 * start time counts as midnight, so the cutoff is never later than the real one.
 */
export function orderEventStart(order: {
  selectedDate?: string | null;
  selectedTime?: string | null;
  event: { dateType?: string; startDate?: Date | null; startTime?: string | null };
}): Date | null {
  const day =
    /^\d{4}-\d{2}-\d{2}/.exec(order.selectedDate ?? "")?.[0] ??
    order.event.startDate?.toISOString().slice(0, 10);
  if (!day) return null;
  const clock =
    // Only a booking has its own start time; a standard event starts when the organizer says.
    clockOf(order.event.dateType === "booking" ? order.selectedTime : null) ??
    clockOf(order.event.startTime) ??
    "00:00";
  const value = new Date(`${day}T${clock}:00+07:00`);
  return Number.isFinite(value.getTime()) ? value : null;
}

export async function requestOrderRefund(uid: string, orderId: string, reason?: string) {
  const result = await db.$transaction(async (tx) => {
    // Lock before reading status: two simultaneous requests would otherwise both see
    // "confirmed" and both return a free order's stock. Payments first, then the order,
    // the same order payment settlement uses, so the two cannot deadlock.
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE "orderId" = ${orderId}::uuid ORDER BY id FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId}::uuid FOR UPDATE`;
    // Check-in locks the ticket, so a ticket cannot be scanned and given back at once.
    await tx.$queryRaw`SELECT id FROM "OrderItem" WHERE "orderId" = ${orderId}::uuid ORDER BY id FOR UPDATE`;
    const order = await tx.order.findFirst({
      where: { id: orderId, user: { authId: uid } },
      include: {
        user: true,
        items: true,
        event: { include: { organizer: { include: { user: true } } } },
        payments: {
          orderBy: { createdAt: "desc" },
          include: { refunds: { orderBy: { createdAt: "desc" } } },
        },
      },
    });
    if (!order) throw new HttpError(404, "Ticket order not found");
    // Nothing was paid for a free order, so its messages say "cancel", never "refund".
    const isFree = order.totalKip === 0;
    if (order.status === "cancelled" || order.status === "refunded")
      throw new HttpError(
        409,
        isFree
          ? "This ticket has already been cancelled"
          : "This ticket order has already been refunded or cancelled",
      );
    if (order.status !== "confirmed")
      throw new HttpError(409, "Only confirmed ticket orders can be refunded");
    if (order.items.some((item) => item.status === "checked_in"))
      throw new HttpError(409, `Checked-in tickets cannot be ${isFree ? "cancelled" : "refunded"}`);
    // "Allow refunds" is about returning money. A free ticket can always be given back,
    // so the seat opens up for someone else.
    if (!isFree && order.event.allowRefunds === false)
      throw new HttpError(409, "The organizer does not allow refunds for this event");
    if (order.event.status !== "cancelled") {
      const startsAt = orderEventStart(order);
      if (startsAt && Date.now() > startsAt.getTime() - REFUND_CUTOFF_MS)
        throw new HttpError(
          409,
          isFree
            ? "Free tickets can be cancelled up to 48 hours before the event starts"
            : "Refund requests close 48 hours before the event starts",
        );
    }

    const refundReason = reason?.trim() || "Customer requested refund from Ticket Dashboard";

    // Refunds are only ever raised against a payment the provider confirmed.
    // Never create or promote a Payment here: that would fabricate revenue.
    const payment = order.payments.find((p) => p.state === "completed") ?? null;
    if (!payment && order.totalKip > 0)
      throw new HttpError(
        409,
        "This order has no confirmed payment to refund. Contact support so an admin can check it.",
      );

    if (payment) {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id}::uuid FOR UPDATE`;
      const existingActive = await tx.refund.findFirst({
        where: {
          paymentId: payment.id,
          status: { in: ["pending_approval", "approved", "processing", "succeeded"] },
        },
        orderBy: { createdAt: "desc" },
      });
      if (existingActive) {
        return { order, refund: existingActive };
      }

      const refund = await tx.refund.create({
        data: {
          paymentId: payment.id,
          amountKip: payment.amountKip,
          currency: payment.currency,
          reason: refundReason,
          status: "pending_approval",
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: order.user.id,
          action: "refund.requested",
          entityType: "Refund",
          entityId: refund.id,
          metadata: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            amountKip: refund.amountKip,
          },
        },
      });

      await createNotification(
        uid,
        {
          type: "ticket",
          topic: "refunds",
          title: "Refund request submitted",
          titleLo: "ສົ່ງຄຳຮ້ອງຂໍຄືນເງິນສຳເລັດ",
          message: `Your refund request for ${order.eventTitle} (${order.orderNumber}) has been submitted. Your ticket cannot be used while we check it.`,
          messageLo: `ຄຳຮ້ອງຂໍຄືນເງິນສຳລັບ ${order.eventTitle} (${order.orderNumber}) ຖືກສົ່ງແລ້ວ. ປີ້ໃຊ້ບໍ່ໄດ້ໃນລະຫວ່າງກວດສອບ.`,
          data: { orderId: order.id, refundId: refund.id },
        },
        tx,
      );

      for (const adminUid of await activeAdminUids(tx)) {
        await createNotification(
          adminUid,
          {
            type: "noted",
            title: "New ticket refund request",
            titleLo: "ມີຄຳຮ້ອງຂໍຄືນເງິນປີ້ໃໝ່",
            message: `${order.orderNumber} requested a refund for ${order.eventTitle}.`,
            messageLo: `ຄຳສັ່ງຊື້ ${order.orderNumber} ຂໍຄືນເງິນສຳລັບງານ ${order.eventTitle}.`,
            data: { orderId: order.id, refundId: refund.id },
          },
          tx,
        );
      }

      return { order, refund };
    }

    // Free ticket order (0 LAK): cancel/refund immediately and return stock.
    await releaseOrderStock(tx, order.id);
    const updatedOrder = await tx.order.update({
      where: { id: order.id },
      data: { status: "refunded" },
    });
    await tx.orderItem.updateMany({
      where: { orderId: order.id },
      data: { status: "refunded" },
    });
    await tx.auditLog.create({
      data: {
        actorId: order.user.id,
        action: "order.free_refunded",
        entityType: "Order",
        entityId: order.id,
        metadata: { orderNumber: order.orderNumber },
      },
    });
    return { order: updatedOrder, refund: null };
  });
  // Paid refunds wait for an admin; free orders were refunded on the spot.
  if (result.refund)
    void alertAdmins(`Refund request for order ${result.order.orderNumber} needs review.`);
  return result;
}
export async function createOrder(input: CreateOrderInput) {
  if (input.paymentTxnId)
    throw new HttpError(400, "Payment references must be created by the server");
  const user = await getOrCreateUser(input.uid, input.email);
  const result = await db.$transaction(async (tx) => {
    const event = await tx.event.findFirst({
      where: /^[0-9a-f-]{36}$/i.test(input.eventId)
        ? { id: input.eventId }
        : { slug: input.eventId },
      include: {
        organizer: { include: { user: true } },
        privateDetails: true,
        dates: { select: { date: true }, orderBy: { date: "asc" } },
      },
    });
    if (!event) throw new HttpError(404, "Event not found");
    // Share the event lock with moderation so a cancellation cannot miss a new order.
    const [locked] = await tx.$queryRaw<
      Array<{ status: string; salesPausedAt: Date | null }>
    >`SELECT status, "salesPausedAt" FROM "Event"
      WHERE id = ${event.id}::uuid FOR UPDATE`;
    if (locked?.status !== "published")
      throw new HttpError(409, "Tickets are not on sale for this event");
    if (locked.salesPausedAt) throw new HttpError(409, "Ticket sales are paused for this event");
    if (event.organizer.user.isSuspended || event.organizer.user.deletedAt)
      throw new HttpError(409, "Tickets are not on sale for this event");
    // Tier identifiers are canonical UUIDs; names are not purchase identifiers.
    if (!/^[0-9a-f-]{36}$/i.test(input.tierId)) throw new HttpError(404, "Ticket type not found");
    const tier = await tx.ticketTier.findFirst({
      where: { id: input.tierId, eventId: event.id, isActive: true },
    });
    if (!tier) throw new HttpError(404, "Ticket type not found");
    const qty = input.quantity;
    if (!Number.isSafeInteger(qty) || qty < 1) throw new HttpError(400, "Invalid quantity");
    // First come, first served — but a buyer retrying checkout must not be blocked by their
    // own unpaid order for the same ticket. Release it (as if it had expired) before counting.
    // A payment that still arrives for it is refunded by settlePaidPayment.
    const abandoned = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE "Order" o SET status = 'cancelled', "updatedAt" = now()
      WHERE o."userId" = ${user.id}::uuid AND o."eventId" = ${event.id}::uuid
        AND o.status = 'pending'
        AND EXISTS (SELECT 1 FROM "OrderItem" i WHERE i."orderId" = o.id AND i."tierId" = ${tier.id}::uuid)
      RETURNING o.id`;
    for (const { id } of abandoned) {
      await releaseOrderStock(tx, id);
      await tx.orderItem.updateMany({ where: { orderId: id }, data: { status: "void" } });
      await tx.auditLog.create({
        data: { action: "order.replaced", entityType: "Order", entityId: id },
      });
    }
    let selectedDate = input.selectedDate;
    if (event.dateType === "booking") {
      const date = input.selectedDate?.slice(0, 10);
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !input.selectedTime)
        throw new HttpError(422, "Select a valid booking date and time");
      // Booking opens from today up to BOOKING_WINDOW_DAYS ahead.
      if (date < laosToday(new Date()) || date > lastBookableDay())
        throw new HttpError(
          422,
          `Bookings are open from today up to ${BOOKING_WINDOW_DAYS} days ahead`,
        );
      const bookingDate = await tx.eventDate.findFirst({
        where: {
          eventId: event.id,
          date: new Date(`${date}T00:00:00Z`),
        },
      });
      if (
        !bookingDate ||
        !Array.isArray(bookingDate.timeSlots) ||
        !bookingDate.timeSlots.includes(input.selectedTime)
      )
        throw new HttpError(422, "The selected booking session is unavailable");
      if (hasSlotStarted(date, input.selectedTime))
        throw new HttpError(422, "This time has already started. Choose a later time");
      // Days the organizer closed and slots they paused in "Manage bookings".
      const blocked = bookingBlockReason(
        await readBookingOverrides(tx, event.id),
        date,
        input.selectedTime,
      );
      if (blocked) throw new HttpError(422, blocked);
      const capacities = event.privateDetails?.bookingSlotCapacities;
      const capacity =
        capacities && typeof capacities === "object" && !Array.isArray(capacities)
          ? capacities[input.selectedTime]
          : null;
      const limit = typeof capacity === "number" ? capacity : bookingDate.capacity;
      if (limit != null) {
        const reserved = await tx.orderItem.count({
          where: {
            status: { in: ["valid", "checked_in", "pending"] },
            order: {
              eventId: event.id,
              selectedDate: { in: [date, `${date}T00:00:00.000Z`, input.selectedDate!] },
              selectedTime: input.selectedTime,
              OR: [{ status: "confirmed" }, { status: "pending", expiresAt: { gt: new Date() } }],
            },
          },
        });
        if (reserved + qty > limit) throw new HttpError(409, "This booking session is full");
      }
      selectedDate = date;
    } else {
      if (checkInEndedOn(event)) throw new HttpError(409, "This event has ended");
      // The organizer set the days. A day from the request counts only when it is one of them,
      // because the ticket's day decides when it can still be cancelled or refunded.
      const isoDay = (d: Date) => d.toISOString().slice(0, 10);
      const asked = input.selectedDate?.slice(0, 10);
      const first = event.startDate ? isoDay(event.startDate) : undefined;
      const last = event.endDate ? isoDay(event.endDate) : first;
      const isEventDay = (day: string) =>
        event.dates.length
          ? day === first || event.dates.some((d) => isoDay(d.date) === day)
          : Boolean(first && last && day >= first && day <= last);
      if (asked && first && !isEventDay(asked)) selectedDate = first;
    }
    const attendees = validateAttendees(
      event.privateDetails?.attendeeQuestions,
      event.requireEveryTicketInfo,
      qty,
      input.attendees,
      event.buyerFields,
    );
    const windows = event.privateDetails?.ticketSaleWindows;
    // Booking events roll forward with no end date and the form shows no sale dates for
    // them, so a leftover window must not silently stop bookings.
    const window =
      event.dateType !== "booking" && Array.isArray(windows) ? windows[tier.sortOrder] : null;
    if (window && typeof window === "object" && !Array.isArray(window)) {
      const starts = saleBoundary(window.saleStartDate, window.saleStartTime, false);
      const ends = saleBoundary(window.saleEndDate, window.saleEndTime, true);
      if ((starts && starts > new Date()) || (ends && ends < new Date()))
        throw new HttpError(409, "Tickets are outside their sale window");
    }
    if (tier.perOrderLimit && qty > tier.perOrderLimit)
      throw new HttpError(422, "Per-order ticket limit exceeded");
    // The organizer's "Max tickets per user" counts every ticket the buyer still holds for
    // this event, not only this order. Booking events count per visit day, so a regular
    // guest can come back another day. Cancelled, refunded and expired tickets do not count.
    // The event row lock above stops two simultaneous orders from both passing.
    if (event.maxTicketsPerOrder) {
      const owned = await tx.orderItem.count({
        where: {
          status: { in: ["valid", "checked_in", "pending"] },
          order: {
            userId: user.id,
            eventId: event.id,
            // Walk-in guests are stored under the organizer who added them.
            orderNumber: { not: { startsWith: "WLK-" } },
            ...(event.dateType === "booking"
              ? { selectedDate: { in: [selectedDate!, `${selectedDate}T00:00:00.000Z`] } }
              : {}),
            OR: [{ status: "confirmed" }, { status: "pending", expiresAt: { gt: new Date() } }],
          },
        },
      });
      // Checkout reads both numbers from this message to translate it (Checkout.tsx).
      if (owned + qty > event.maxTicketsPerOrder)
        throw new HttpError(
          422,
          `The limit is ${event.maxTicketsPerOrder} per person and you already have ${owned}`,
        );
    }
    const subtotal = tier.priceKip * qty;
    if (!Number.isSafeInteger(subtotal) || subtotal > 2147483647)
      throw new HttpError(422, "Order amount exceeds supported limit");
    let discount = 0;
    let couponCode: string | undefined;
    if (input.couponCode) {
      const now = new Date();
      const coupon = await tx.coupon.findFirst({
        where: {
          eventId: event.id,
          code: { equals: input.couponCode.trim(), mode: "insensitive" },
        },
      });
      if (
        !coupon ||
        !coupon.isActive ||
        (coupon.startsAt && coupon.startsAt > now) ||
        (coupon.expiresAt && coupon.expiresAt < now)
      )
        throw new HttpError(422, "Invalid or expired coupon");
      // The event row lock serializes coupon usage and stock reservations together.
      const usedWhere = {
        eventId: event.id,
        couponCode: coupon.code,
        OR: [
          { status: { in: ["confirmed", "refunded"] as ("confirmed" | "refunded")[] } },
          { status: "pending" as const, expiresAt: { gt: now } },
        ],
      };
      const [uses, userUses] = await Promise.all([
        tx.order.count({ where: usedWhere }),
        tx.order.count({ where: { ...usedWhere, userId: user.id } }),
      ]);
      if (
        (coupon.maxRedemptions != null && uses >= coupon.maxRedemptions) ||
        (coupon.maxUsesPerUser != null && userUses >= coupon.maxUsesPerUser)
      )
        throw new HttpError(422, "Coupon usage limit reached");
      discount =
        coupon.discountType === "percent"
          ? Math.floor((subtotal * Math.min(coupon.discountValue, 100)) / 100)
          : coupon.discountValue;
      discount = Math.min(subtotal, discount, coupon.maxDiscountAmount ?? subtotal);
      couponCode = coupon.code;
    }
    const total = subtotal - discount;
    if (input.freeOnly && total !== 0)
      throw new HttpError(409, "This ticket requires a payment provider");
    if (
      total > 0 &&
      !paymentService.getReadiness().checkoutEnabled &&
      (!env.isTest || Boolean(input.paymentMethod))
    )
      throw new HttpError(503, "Paid ticket checkout is temporarily unavailable");
    const changed =
      await tx.$executeRaw`UPDATE "TicketTier" SET "quantitySold" = "quantitySold" + ${qty} WHERE id = ${tier.id}::uuid AND ("quantityTotal" IS NULL OR "quantitySold" + ${qty} <= "quantityTotal")`;
    if (!changed) throw new HttpError(409, "Not enough tickets left");
    const paid = total === 0;
    // Use one database clock for both reservation and expiry (application hosts may drift).
    const [clock] = await tx.$queryRaw<
      Array<{ expiresAt: Date }>
    >`SELECT now() + interval '15 minutes' AS "expiresAt"`;
    const orderNumber = await newOrderNumber(tx);
    const ticketPrefix = `PSK-${orderNumber.replace(/^PSK-?/, "")}`;
    const order = await tx.order.create({
      data: {
        orderNumber,
        userId: user.id,
        eventId: event.id,
        eventTitle: event.title,
        status: paid ? "confirmed" : "pending",
        subtotalKip: subtotal,
        discountKip: discount,
        couponCode,
        totalKip: total,
        expiresAt: clock.expiresAt,
        paidAt: paid ? new Date() : null,
        buyerEmail: input.email,
        selectedDate,
        selectedTime: input.selectedTime,
        items: {
          create: Array.from({ length: qty }, (_, i) => {
            const a = attendees[i];
            return {
              tierId: tier.id,
              tierName: tier.name,
              unitPriceKip: tier.priceKip,
              // The order number is already unique; append the item index to
              // keep each ticket in a multi-ticket order unique without a UUID.
              ticketCode: ticketPrefix + "-" + (i + 1),
              status: paid ? ("valid" as const) : ("pending" as const),
              attendeeName: [a?.firstName, a?.lastName].filter(Boolean).join(" ") || null,
              attendeeEmail: a?.email,
              attendeePhone: a?.phone,
              customAnswers: a?.customAnswers,
            };
          }),
        },
        ...(paid
          ? {}
          : {
              payments: {
                create: {
                  provider: "phajay",
                  amountKip: total,
                  currency: "LAK",
                },
              },
            }),
      },
      include: { items: true },
    });
    // Paid orders are announced when PhaJay confirms the payment (settlePaidPayment);
    // an "awaiting payment" note here would stay behind for every abandoned checkout.
    if (paid) {
      const count = order.items.length;
      await createNotification(
        input.uid,
        {
          type: "ticket",
          title: "Ticket confirmed",
          titleLo: "ຢືນຢັນປີ້ແລ້ວ",
          message: `Your ${count === 1 ? "ticket" : `${count} tickets`} for ${event.title} (${order.orderNumber}) ${count === 1 ? "is" : "are"} ready in My Tickets.`,
          messageLo: `ປີ້ ${count} ໃບ ສຳລັບ ${event.title} (${order.orderNumber}) ພ້ອມໃຊ້ຢູ່ໃນ ປີ້ຂອງຂ້ອຍ.`,
          data: { eventId: event.id, orderId: order.id },
        },
        tx,
      );
    }
    if (paid && event.organizer.user.authId !== input.uid)
      await createNotification(
        event.organizer.user.authId,
        {
          type: "ticket",
          title: "New ticket order",
          titleLo: "ມີຄຳສັ່ງຊື້ປີ້ໃໝ່",
          message: `${order.orderNumber}: ${order.items.length} ticket(s) for ${event.title}.`,
          messageLo: `${order.orderNumber}: ປີ້ ${order.items.length} ໃບ ສຳລັບ ${event.title}.`,
          data: { eventId: event.id, orderId: order.id },
        },
        tx,
      );
    const { items, ...row } = order;
    return {
      order: row,
      items,
      organizerUid:
        paid && event.organizer.user.authId !== input.uid ? event.organizer.user.authId : null,
    };
  });
  if (
    result.order.totalKip === 0 ||
    (!paymentService.getReadiness().checkoutEnabled && env.isTest && !input.paymentMethod)
  )
    return { ...result, checkout: null };
  try {
    const checkout = await paymentService.createCheckoutForOrder(
      result.order.id,
      input.paymentMethod,
    );
    return { ...result, checkout };
  } catch (error) {
    // Release the reservation if checkout creation fails. A delayed provider
    // callback is still handled as a late payment and queued for refund.
    await db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: result.order.id } });
      if (!order || order.status !== "pending") return;
      await releaseOrderStock(tx, order.id);
      await tx.order.update({ where: { id: order.id }, data: { status: "cancelled" } });
      await tx.orderItem.updateMany({ where: { orderId: order.id }, data: { status: "void" } });
      await tx.payment.updateMany({ where: { orderId: order.id }, data: { state: "failed" } });
    });
    throw error;
  }
}
export async function releaseExpiredOrders() {
  return db.$transaction(async (tx) => {
    const expired = await tx.$queryRaw<
      Array<{ id: string }>
    >`UPDATE "Order" SET status = 'cancelled', "updatedAt" = now() WHERE status = 'pending' AND "expiresAt" <= now() RETURNING id`;
    for (const { id } of expired) {
      await releaseOrderStock(tx, id);
      await tx.orderItem.updateMany({ where: { orderId: id }, data: { status: "void" } });
      await tx.auditLog.create({
        data: { action: "order.expired", entityType: "Order", entityId: id },
      });
    }
    return expired.length;
  });
}
