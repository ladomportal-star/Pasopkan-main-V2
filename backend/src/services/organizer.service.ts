import {
  checkInEndedOn,
  checkInOpensOn,
  eventDaysSelect,
  isBookedNow,
  laosToday,
} from "./booking-window.service.ts";
import {
  checkedInBy,
  checkedInBySelect,
  refundWaiting,
  waitingRefundSelect,
} from "./checkin.service.ts";
import { randomBytes } from "node:crypto";
import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { createNotification } from "./notification.service.ts";
import { alertAdmins, clip } from "./admin-alert.service.ts";
import { bookingOverridesKey, readBookingOverrides } from "./booking-overrides.service.ts";
import {
  nextPayoutFee,
  payoutEntries,
  getPayoutBillUrl,
  netSalesByEvent,
} from "./payout.service.ts";
import type {
  CreateWalkinBody,
  OrganizerAttendeesQuery,
  OrganizerBankDetailsBody,
  RescheduleAttendeeBody,
} from "../validators/organizer.validator.ts";

const paidTicketStatuses = ["valid", "checked_in"] as const;
const LAO_OFFSET_MS = 7 * 60 * 60 * 1000;

function toLaoDate(d: Date): Date {
  return new Date(d.getTime() + LAO_OFFSET_MS);
}

/** Whole years between a birth date and a day. */
function ageOn(birth: Date, day: Date): number {
  const hadBirthday =
    day.getUTCMonth() > birth.getUTCMonth() ||
    (day.getUTCMonth() === birth.getUTCMonth() && day.getUTCDate() >= birth.getUTCDate());
  return day.getUTCFullYear() - birth.getUTCFullYear() - (hadBirthday ? 0 : 1);
}

function toLaoDateStr(d: Date): string {
  return toLaoDate(d).toISOString().slice(0, 10);
}

async function assertEventOwnerOrAdmin(eventId: string, uid: string) {
  const [actor, event] = await Promise.all([
    db.user.findUnique({
      where: { authId: uid },
      select: { id: true, role: true },
    }),
    db.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        status: true,
        ...eventDaysSelect,
        organizerId: true,
        organizer: { select: { userId: true } },
      },
    }),
  ]);
  if (!actor || !event || (actor.role !== "admin" && event.organizer.userId !== actor.id)) {
    throw new HttpError(403, "Not authorized to manage this event");
  }
  return { actor, event };
}

export async function listOrganizerAttendees(
  eventId: string,
  uid: string,
  query: OrganizerAttendeesQuery,
) {
  const { event } = await assertEventOwnerOrAdmin(eventId, uid);

  const search = query.q?.trim();
  const paidWhere = {
    order: { eventId, status: "confirmed" as const },
    status: { in: [...paidTicketStatuses] },
  };
  const where = {
    ...paidWhere,
    ...(search
      ? {
          OR: [
            { ticketCode: { contains: search, mode: "insensitive" as const } },
            { attendeeName: { contains: search, mode: "insensitive" as const } },
            { attendeeEmail: { contains: search, mode: "insensitive" as const } },
            { attendeePhone: { contains: search, mode: "insensitive" as const } },
            { order: { orderNumber: { contains: search, mode: "insensitive" as const } } },
            { order: { buyerName: { contains: search, mode: "insensitive" as const } } },
            { order: { buyerEmail: { contains: search, mode: "insensitive" as const } } },
            { order: { buyerPhone: { contains: search, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [totalPaid, checkedIn, revenueAgg, couponOrders, rows] = await Promise.all([
    db.orderItem.count({ where: paidWhere }),
    db.orderItem.count({ where: { ...paidWhere, status: "checked_in" } }),
    db.order.aggregate({
      where: { eventId, status: "confirmed" },
      _sum: { totalKip: true },
    }),
    query.cursor
      ? Promise.resolve([])
      : db.order.findMany({
          where: {
            eventId,
            status: "confirmed",
            couponCode: { not: null },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
          select: {
            id: true,
            orderNumber: true,
            eventId: true,
            eventTitle: true,
            couponCode: true,
            discountKip: true,
            totalKip: true,
            buyerName: true,
            buyerEmail: true,
            buyerPhone: true,
            paidAt: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                publicId: true,
                firstName: true,
                lastName: true,
                email: true,
                phone: true,
              },
            },
            items: {
              take: 1,
              select: { tierName: true },
            },
          },
        }),
    db.orderItem.findMany({
      where,
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true,
        tierId: true,
        ticketCode: true,
        tierName: true,
        unitPriceKip: true,
        status: true,
        attendeeName: true,
        attendeeEmail: true,
        attendeePhone: true,
        customAnswers: true,
        createdAt: true,
        checkIn: {
          select: {
            checkedInAt: true,
            gate: true,
            ...checkedInBySelect,
          },
        },
        order: {
          select: {
            orderNumber: true,
            buyerName: true,
            buyerEmail: true,
            buyerPhone: true,
            selectedDate: true,
            selectedTime: true,
            paidAt: true,
            payments: waitingRefundSelect,
          },
        },
      },
    }),
  ]);

  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  return {
    attendees: page.map(({ order, checkIn, ...ticket }) => ({
      ...ticket,
      attendeeName: ticket.attendeeName ?? order.buyerName,
      attendeeEmail: ticket.attendeeEmail ?? order.buyerEmail,
      attendeePhone: ticket.attendeePhone ?? order.buyerPhone,
      orderNumber: order.orderNumber,
      refundWaiting: refundWaiting(order),
      selectedDate: order.selectedDate,
      selectedTime: order.selectedTime,
      paidAt: order.paidAt,
      checkedInAt: checkIn?.checkedInAt ?? null,
      gate: checkIn?.gate ?? null,
      checkedInBy: checkedInBy(checkIn),
    })),
    stats: {
      totalPaid,
      checkedIn,
      notCheckedIn: totalPaid - checkedIn,
      totalIncomeKip: revenueAgg._sum.totalKip ?? 0,
    },
    checkInOpensOn: checkInOpensOn(event),
    checkInEndedOn: checkInEndedOn(event),
    couponRedemptions: couponOrders.map((o) => {
      const fullName = [o.user.firstName, o.user.lastName].filter(Boolean).join(" ").trim();
      return {
        id: o.id,
        couponCode: o.couponCode!,
        eventId: o.eventId,
        eventTitle: o.eventTitle,
        userId: o.user.publicId || o.user.id.slice(0, 8),
        userName: o.buyerName || fullName || "Attendee",
        userEmail: o.buyerEmail || o.user.email || "",
        userPhone: o.buyerPhone || o.user.phone || "",
        orderId: o.orderNumber,
        tierName: o.items[0]?.tierName || "General",
        discountSaved: o.discountKip,
        totalPaid: o.totalKip,
        usedAt: (o.paidAt ?? o.createdAt).toISOString(),
      };
    }),
    nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
  };
}

/** A ticket for a day that is over could never be used. */
function assertDayNotOver(day: string, time?: string | null) {
  if (day < laosToday(new Date()) && !isBookedNow(day, time))
    throw new HttpError(422, "This day is over. Choose today or a later day");
}

export async function rescheduleOrganizerBooking(
  eventId: string,
  itemId: string,
  uid: string,
  body: RescheduleAttendeeBody,
) {
  const { actor } = await assertEventOwnerOrAdmin(eventId, uid);
  assertDayNotOver(body.selectedDate, body.selectedTime);
  return db.$transaction(async (tx) => {
    // Check-in locks the ticket too, so it cannot be used and moved at the same moment.
    await tx.$queryRaw`SELECT o.id FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o.id WHERE i.id = ${itemId}::uuid FOR UPDATE OF o`;
    await tx.$queryRaw`SELECT id FROM "OrderItem" WHERE "orderId" = (SELECT "orderId" FROM "OrderItem" WHERE id = ${itemId}::uuid) ORDER BY id FOR UPDATE`;
    const item = await tx.orderItem.findUnique({
      where: { id: itemId },
      include: {
        order: {
          include: { items: { select: { status: true } }, user: { select: { authId: true } } },
        },
      },
    });
    if (!item || item.order.eventId !== eventId) {
      throw new HttpError(404, "Booking ticket not found for this event");
    }
    // The date belongs to the whole order, so every ticket in it has to be unused.
    if (item.order.items.some((ticket) => ticket.status === "checked_in"))
      throw new HttpError(409, "A ticket in this order was already used, so its day cannot change");
    if (item.order.status !== "confirmed" || item.status !== "valid")
      throw new HttpError(409, "This ticket is not active, so its day cannot change");
    const updatedOrder = await tx.order.update({
      where: { id: item.orderId },
      data: {
        selectedDate: body.selectedDate,
        selectedTime: body.selectedTime ?? null,
      },
      select: {
        id: true,
        orderNumber: true,
        selectedDate: true,
        selectedTime: true,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "booking.rescheduled",
        entityType: "Order",
        entityId: item.orderId,
        metadata: {
          eventId,
          itemId,
          previousDate: item.order.selectedDate,
          previousTime: item.order.selectedTime,
          selectedDate: body.selectedDate,
          selectedTime: body.selectedTime ?? null,
        },
      },
    });
    // The gate refuses the old day from now on, so the guest has to know. Walk-in orders belong to
    // the organizer's own account.
    const { order } = item;
    if (
      order.userId !== actor.id &&
      !order.orderNumber.startsWith("WLK-") &&
      (order.selectedDate?.slice(0, 10) !== body.selectedDate ||
        (order.selectedTime ?? null) !== (body.selectedTime ?? null))
    ) {
      const when = [body.selectedDate.split("-").reverse().join("/"), body.selectedTime]
        .filter(Boolean)
        .join(" · ");
      await createNotification(
        order.user.authId,
        {
          type: "ticket",
          title: "Your booking was moved",
          titleLo: "ວັນຈອງຂອງທ່ານຖືກປ່ຽນ",
          message: `The organizer moved your booking for ${order.eventTitle} (${order.orderNumber}) to ${when}. Your ticket works only on that day.`,
          messageLo: `ຜູ້ຈັດງານໄດ້ປ່ຽນວັນຈອງ ${order.eventTitle} (${order.orderNumber}) ເປັນ ${when}. ປີ້ໃຊ້ໄດ້ສະເພາະວັນນັ້ນ.`,
          data: { orderId: order.id },
        },
        tx,
      );
    }
    return { booking: updatedOrder };
  });
}

export async function createOrganizerWalkinBooking(
  eventId: string,
  uid: string,
  body: CreateWalkinBody,
) {
  const { actor, event } = await assertEventOwnerOrAdmin(eventId, uid);
  if (!["published", "sold_out", "completed"].includes(event.status))
    throw new HttpError(409, "Walk-in tickets can only be added to a live event");
  if (event.dateType === "booking") assertDayNotOver(body.selectedDate, body.selectedTime);
  // Its ticket could never be checked in.
  if (checkInEndedOn(event)) throw new HttpError(409, "This event is over");
  return db.$transaction(async (tx) => {
    const tiers = await tx.ticketTier.findMany({
      where: { eventId, isActive: true },
      orderBy: { sortOrder: "asc" },
    });
    if (tiers.length === 0) {
      throw new HttpError(409, "Event has no active ticket tiers");
    }
    const tier = body.tierId ? tiers.find((t) => t.id === body.tierId) : tiers[0];
    if (!tier) throw new HttpError(409, "This ticket type is no longer available");
    // Reserve in one statement, as online sales do, so two sales cannot take the same last ticket.
    const reserved =
      await tx.$executeRaw`UPDATE "TicketTier" SET "quantitySold" = "quantitySold" + ${body.quantity} WHERE id = ${tier.id}::uuid AND ("quantityTotal" IS NULL OR "quantitySold" + ${body.quantity} <= "quantityTotal")`;
    if (!reserved) {
      throw new HttpError(409, "Selected ticket tier does not have enough remaining capacity");
    }

    // A booking for another day cannot be checked in yet.
    const checkInNow =
      body.markCheckedIn &&
      (event.dateType === "booking"
        ? isBookedNow(body.selectedDate, body.selectedTime)
        : !checkInOpensOn(event));
    const now = new Date();
    const orderNumber = `WLK-${now.getTime().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;
    const cleanEmail = body.attendeeEmail?.trim() || null;
    const cleanPhone = body.attendeePhone?.trim() || null;

    // On-site walk-ins are collected directly at the organizer desk (not via PhaJay),
    // so totalKip is recorded as 0 to keep platform online payout accounting exact.
    const order = await tx.order.create({
      data: {
        orderNumber,
        userId: actor.id,
        eventId,
        eventTitle: event.title,
        status: "confirmed",
        subtotalKip: 0,
        discountKip: 0,
        totalKip: 0,
        selectedDate: body.selectedDate,
        selectedTime: body.selectedTime ?? null,
        buyerName: body.attendeeName,
        buyerEmail: cleanEmail,
        buyerPhone: cleanPhone,
        expiresAt: now,
        paidAt: now,
      },
    });

    const createdItems = [];
    for (let i = 0; i < body.quantity; i++) {
      const ticketCode = `tk_walk_${randomBytes(4).toString("hex")}`;
      const item = await tx.orderItem.create({
        data: {
          orderId: order.id,
          tierId: tier.id,
          tierName: tier.name,
          unitPriceKip: tier.priceKip,
          ticketCode,
          status: checkInNow ? "checked_in" : "valid",
          attendeeName: body.attendeeName,
          attendeeEmail: cleanEmail,
          attendeePhone: cleanPhone,
          customAnswers: {
            booking_type: "On-site Walk-in",
            registered_by: "Organizer Desk",
          },
        },
      });
      if (checkInNow) {
        await tx.checkIn.create({
          data: {
            orderItemId: item.id,
            checkedInByUserId: actor.id,
            gate: "On-site Walkin Desk",
          },
        });
      }
      createdItems.push(item);
    }

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "booking.walkin_created",
        entityType: "Order",
        entityId: order.id,
        metadata: {
          eventId,
          tierId: tier.id,
          quantity: body.quantity,
          selectedDate: body.selectedDate,
          selectedTime: body.selectedTime ?? null,
          markCheckedIn: body.markCheckedIn,
        },
      },
    });

    return { orderNumber: order.orderNumber, items: createdItems };
  });
}

export async function getBookingDayOverrides(eventId: string, uid: string) {
  await assertEventOwnerOrAdmin(eventId, uid);
  return { overrides: await readBookingOverrides(db, eventId) };
}

export async function saveBookingDayOverrides(
  eventId: string,
  uid: string,
  overrides: Record<string, unknown>,
) {
  const { actor } = await assertEventOwnerOrAdmin(eventId, uid);
  const key = bookingOverridesKey(eventId);
  const saved = await db.$transaction(async (tx) => {
    const row = await tx.siteSetting.upsert({
      where: { id: key },
      create: { id: key, data: overrides as object },
      update: { data: overrides as object },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "booking.overrides_updated",
        entityType: "Event",
        entityId: eventId,
      },
    });
    return row;
  });
  return { overrides: saved.data };
}

export async function getOrganizerPayoutsAndBank(uid: string) {
  const user = await db.user.findUnique({
    where: { authId: uid },
    include: { organizer: true },
  });
  if (!user) throw new HttpError(401, "Sign in required");

  const organizer = user.organizer;
  const bankAccount =
    organizer?.bankName && organizer?.accountNumber
      ? {
          bankName: organizer.bankName,
          accountName: organizer.accountHolder || organizer.name || "",
          accountNumber: organizer.accountNumber,
          updatedAt: organizer.bankUpdatedAt?.toISOString() ?? null,
        }
      : null;

  if (!organizer && user.role !== "admin") {
    return { bankAccount: null, payouts: [] };
  }

  const events = await db.event.findMany({
    where: organizer ? { organizerId: organizer.id } : {},
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      title: true,
      status: true,
      startDate: true,
      updatedAt: true,
      organizer: {
        select: {
          bankName: true,
          accountHolder: true,
          accountNumber: true,
        },
      },
      payouts: true,
    },
  });

  if (events.length === 0) {
    return { bankAccount, payouts: [] };
  }

  const eventIds = events.map((e) => e.id);
  // The same sum the admin pays from, so both sides always see one amount.
  const [grossMap, soldRows] = await Promise.all([
    netSalesByEvent(eventIds),
    db.orderItem.findMany({
      where: {
        order: { status: "confirmed", eventId: { in: eventIds } },
        status: { in: [...paidTicketStatuses] },
      },
      select: { order: { select: { eventId: true } } },
    }),
  ]);

  const soldMap = new Map<string, number>();
  for (const item of soldRows) {
    soldMap.set(item.order.eventId, (soldMap.get(item.order.eventId) ?? 0) + 1);
  }

  const payouts = events.flatMap((e) =>
    // A cancelled event's sales go back to the buyers, so they never wait for a payout.
    payoutEntries(e.payouts, grossMap.get(e.id) ?? 0, e.status !== "cancelled").entries.map(
      ({ stored, ...amounts }) => ({
        payoutId: stored?.id ?? null,
        eventId: e.id,
        eventTitle: e.title,
        eventStatus: e.status,
        eventDate: e.startDate ? e.startDate.toISOString().slice(0, 10) : null,
        ticketsSold: soldMap.get(e.id) ?? 0,
        ...amounts,
        bankName: e.organizer.bankName ?? organizer?.bankName ?? null,
        accountName: e.organizer.accountHolder ?? organizer?.accountHolder ?? null,
        accountNumber: e.organizer.accountNumber ?? organizer?.accountNumber ?? null,
      }),
    ),
  );

  return { bankAccount, payouts };
}

export async function getOrganizerPayoutBill(uid: string, eventId: string, payoutId?: string) {
  await assertEventOwnerOrAdmin(eventId, uid);
  return getPayoutBillUrl(eventId, payoutId);
}

type BankFields = {
  bankName?: string | null;
  accountNumber?: string | null;
  accountHolder?: string | null;
};
/** True when an update would change the payout bank details (a field left undefined is kept). */
export function bankDetailsChanged(before: BankFields, after: BankFields) {
  const norm = (v?: string | null) => (v ?? "").trim();
  return (["bankName", "accountNumber", "accountHolder"] as const).some(
    (key) => after[key] !== undefined && norm(after[key]) !== norm(before[key]),
  );
}

export async function updateOrganizerBankDetails(uid: string, body: OrganizerBankDetailsBody) {
  let alertName: string | null = null;
  const result = await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { authId: uid },
      include: { organizer: true },
    });
    if (!user) throw new HttpError(401, "Sign in required");
    if (user.role !== "organizer" && user.role !== "admin") {
      throw new HttpError(403, "Only approved organizers may configure payout bank details");
    }

    const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
    const changed = !user.organizer || bankDetailsChanged(user.organizer, body);
    const hadBank = Boolean(user.organizer?.bankName && user.organizer?.accountNumber);
    const updated = user.organizer
      ? await tx.organizer.update({
          where: { id: user.organizer.id },
          data: {
            bankName: body.bankName,
            accountHolder: body.accountHolder,
            accountNumber: body.accountNumber,
            ...(changed ? { bankUpdatedAt: new Date() } : {}),
          },
        })
      : await tx.organizer.create({
          data: {
            userId: user.id,
            name: fullName || user.email || "Organizer",
            contactEmail: user.email || null,
            contactPhone: user.phone || null,
            bankName: body.bankName,
            accountHolder: body.accountHolder,
            accountNumber: body.accountNumber,
            bankUpdatedAt: new Date(),
          },
        });

    // A changed payout account is what an attacker with a stolen login would do first,
    // so the owner is always told (this notice has no opt-out topic).
    if (changed && hadBank) alertName = updated.name || fullName || "An organizer";
    if (changed && hadBank)
      await createNotification(
        uid,
        {
          type: "system",
          title: "Payout bank account changed",
          titleLo: "ບັນຊີທະນາຄານຮັບເງິນຖືກປ່ຽນ",
          message: `Your payout bank account was changed to ${body.bankName} ending ${body.accountNumber.slice(-4)}. If this wasn't you, contact Pasopkan immediately.`,
          messageLo: `ບັນຊີທະນາຄານຮັບເງິນຂອງທ່ານຖືກປ່ຽນເປັນ ${body.bankName} ລົງທ້າຍ ${body.accountNumber.slice(-4)}. ຖ້າບໍ່ແມ່ນທ່ານ, ກະລຸນາຕິດຕໍ່ Pasopkan ທັນທີ.`,
        },
        tx,
      );

    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "organizer.bank_updated",
        entityType: "Organizer",
        entityId: updated.id,
        metadata: {
          bankName: body.bankName,
          accountHolder: body.accountHolder,
          accountNumberLast4: body.accountNumber.slice(-4),
        },
      },
    });

    return {
      bankAccount: {
        bankName: updated.bankName!,
        accountName: updated.accountHolder!,
        accountNumber: updated.accountNumber!,
        updatedAt: updated.bankUpdatedAt?.toISOString() ?? null,
      },
    };
  });
  // Check a changed payout account with the organizer before the next transfer.
  if (alertName)
    void alertAdmins(
      `"${clip(alertName)}" changed their payout bank account. Confirm before the next transfer.`,
    );
  return result;
}

export async function getOrganizerAnalytics(uid: string) {
  const user = await db.user.findUnique({
    where: { authId: uid },
    include: { organizer: true },
  });
  if (!user || (user.role !== "organizer" && user.role !== "admin")) {
    return { events: [] };
  }

  const events = await db.event.findMany({
    where: { organizer: { userId: user.id } },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      category: true,
      startDate: true,
      maxTicketsPerOrder: true,
      tiers: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          name: true,
          priceKip: true,
          quantityTotal: true,
          quantitySold: true,
        },
      },
      payouts: true,
    },
  });

  if (events.length === 0) {
    return { events: [] };
  }

  const eventIds = events.map((e) => e.id);
  const orders = await db.order.findMany({
    where: {
      eventId: { in: eventIds },
      status: "confirmed",
    },
    select: {
      id: true,
      orderNumber: true,
      eventId: true,
      paidAt: true,
      createdAt: true,
      // The same money rule as payouts (see netSalesByEvent), so both pages agree.
      payments: {
        where: { state: "completed", verifiedAt: { not: null } },
        select: {
          amountKip: true,
          refunds: {
            where: { status: { in: ["approved", "processing", "succeeded"] } },
            select: { amountKip: true },
          },
        },
      },
      user: {
        select: {
          gender: true,
          dateOfBirth: true,
        },
      },
      items: {
        where: { status: { in: [...paidTicketStatuses] } },
        select: {
          id: true,
          tierId: true,
          tierName: true,
          unitPriceKip: true,
          status: true,
          checkIn: {
            select: { checkedInAt: true },
          },
        },
      },
    },
  });

  // Build 7-day rolling window in Laos time (ending today)
  const nowLao = toLaoDate(new Date());
  const last7Dates: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(nowLao);
    d.setUTCDate(d.getUTCDate() - i);
    last7Dates.push(d.toISOString().slice(0, 10));
  }

  const ordersByEvent = new Map<string, typeof orders>();
  for (const order of orders) {
    const list = ordersByEvent.get(order.eventId) ?? [];
    list.push(order);
    ordersByEvent.set(order.eventId, list);
  }

  const analyticsEvents = events.map((ev) => {
    const evOrders = ordersByEvent.get(ev.id) ?? [];
    let grossRevenue = 0;
    let ticketsSold = 0;
    let paidTickets = 0;
    let checkInCount = 0;

    const tierSoldMap = new Map<string, { sold: number; revenue: number }>();
    const dailyMap = new Map<string, { revenue: number; tickets: number }>();
    for (const dateStr of last7Dates) {
      dailyMap.set(dateStr, { revenue: 0, tickets: 0 });
    }
    let baselineRevenueBeforeWindow = 0;
    let baselineTicketsBeforeWindow = 0;

    const hourlyPurchases24 = Array<number>(24).fill(0);
    const hourlyCheckins24 = Array<number>(24).fill(0);

    let maleCount = 0;
    let femaleCount = 0;
    let unspecifiedGenderCount = 0;
    const ageGroups = ["Under 18", "18-24", "25-34", "35-44", "45+"].map((age) => ({
      age,
      male: 0,
      female: 0,
      unspecified: 0,
    }));

    for (const order of evOrders) {
      const orderKip = Math.max(
        0,
        order.payments.reduce(
          (sum, p) => sum + p.amountKip - p.refunds.reduce((s, x) => s + x.amountKip, 0),
          0,
        ),
      );
      grossRevenue += orderKip;
      const itemCount = order.items.length;
      ticketsSold += itemCount;
      if (orderKip > 0) paidTickets += itemCount;

      const orderTime = order.paidAt ?? order.createdAt;
      const orderDateStr = toLaoDateStr(orderTime);
      const orderHour = toLaoDate(orderTime).getUTCHours();
      hourlyPurchases24[orderHour] += itemCount;

      const dayBucket = dailyMap.get(orderDateStr);
      if (dayBucket) {
        dayBucket.revenue += orderKip;
        dayBucket.tickets += itemCount;
      } else if (orderDateStr < last7Dates[0]) {
        baselineRevenueBeforeWindow += orderKip;
        baselineTicketsBeforeWindow += itemCount;
      }

      // A walk-in order belongs to the organizer's own account, not to the guest.
      if (!order.orderNumber.startsWith("WLK-")) {
        const rawGender = (order.user.gender || "").toLowerCase().trim();
        const gender = ["male", "m", "ຊາຍ"].includes(rawGender)
          ? "male"
          : ["female", "f", "ຍິງ"].includes(rawGender)
            ? "female"
            : "unspecified";
        if (gender === "male") maleCount += itemCount;
        else if (gender === "female") femaleCount += itemCount;
        else unspecifiedGenderCount += itemCount;

        if (order.user.dateOfBirth) {
          const age = ageOn(order.user.dateOfBirth, toLaoDate(orderTime));
          const group = age < 18 ? 0 : age < 25 ? 1 : age < 35 ? 2 : age < 45 ? 3 : 4;
          ageGroups[group][gender] += itemCount;
        }
      }

      // Money received for the order, shared between its tickets by list price: coupons
      // lower it, and walk-ins or free tickets bring in nothing here.
      const listKip = order.items.reduce((sum, item) => sum + item.unitPriceKip, 0);
      let listSeen = 0;
      let kipShared = 0;
      for (const item of order.items) {
        const prevTier = tierSoldMap.get(item.tierId) ?? { sold: 0, revenue: 0 };
        prevTier.sold += 1;
        listSeen += item.unitPriceKip;
        const sharedNow = listKip > 0 ? Math.round((orderKip * listSeen) / listKip) : 0;
        prevTier.revenue += sharedNow - kipShared;
        kipShared = sharedNow;
        tierSoldMap.set(item.tierId, prevTier);

        if (item.status === "checked_in" || item.checkIn) {
          checkInCount += 1;
          if (item.checkIn?.checkedInAt) {
            const checkinHour = toLaoDate(item.checkIn.checkedInAt).getUTCHours();
            hourlyCheckins24[checkinHour] += 1;
          }
        }
      }
    }

    const tierBreakdown = ev.tiers.map((tier) => {
      const actual = tierSoldMap.get(tier.id);
      const sold = actual ? actual.sold : 0;
      const capacity = tier.quantityTotal;
      const revenue = actual ? actual.revenue : 0;
      return {
        id: tier.id,
        name: tier.name,
        price: tier.priceKip,
        available: capacity,
        sold,
        revenue,
        fillRate: capacity ? Math.round((sold / capacity) * 100) : null,
      };
    });

    // One unlimited ticket type makes the event unlimited: null, not a made-up number.
    const totalCapacity = ev.tiers.some((t) => t.quantityTotal === null)
      ? null
      : ev.tiers.reduce((acc, t) => acc + (t.quantityTotal ?? 0), 0);

    const feePercent = nextPayoutFee(ev.payouts);
    // Money already paid out keeps the fee it was paid with; the rest uses the next fee.
    const netPayout = payoutEntries(ev.payouts, grossRevenue, true).entries.reduce(
      (sum, entry) => sum + entry.payoutKip,
      0,
    );

    let runningRev = baselineRevenueBeforeWindow;
    let runningTix = baselineTicketsBeforeWindow;
    const dailySales = last7Dates.map((dateStr) => {
      const bucket = dailyMap.get(dateStr) ?? { revenue: 0, tickets: 0 };
      runningRev += bucket.revenue;
      runningTix += bucket.tickets;
      const dayOfWeek = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
      return {
        date: dateStr,
        dayOfWeek,
        revenue: bucket.revenue,
        cumulativeRevenue: runningRev,
        tickets: bucket.tickets,
        cumulativeTickets: runningTix,
      };
    });

    return {
      id: ev.id,
      title: ev.title,
      category: ev.category || "Other",
      date: ev.startDate ? ev.startDate.toISOString().slice(0, 10) : "",
      ticketsSold,
      paidTickets,
      totalCapacity,
      grossRevenue,
      feePercent,
      netPayout,
      checkInCount,
      tierBreakdown,
      dailySales,
      hourlyPurchases24,
      hourlyCheckins24,
      demographics: {
        gender: {
          male: maleCount,
          female: femaleCount,
          unspecified: unspecifiedGenderCount,
        },
        ageGroups,
      },
    };
  });

  return { events: analyticsEvents };
}
