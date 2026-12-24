import { db } from "../config/database.ts";
import {
  checkInEndedOn,
  checkInOpensOn,
  eventDaysSelect,
  isBookedNow,
} from "./booking-window.service.ts";
import { staffBuyerFields } from "./event-registration.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import type { CreateCheckinBody } from "../validators/checkin.validator.ts";
import { attendeeQuestionsSchema } from "../validators/event.validator.ts";
import type { Prisma } from "../lib/prisma.ts";
/** Who is scanning: a signed-in account, or the id from a staff link (no account needed). */
export type Scanner = { uid: string } | { staffKey: string };

/** The staff entry a link opens. The entry's random id is the secret in the link. */
export async function staffLinkEntry(tx: Prisma.TransactionClient, staffKey: string) {
  const entry = await tx.eventStaff.findUnique({ where: { id: staffKey } });
  if (!entry || entry.revokedAt)
    throw new HttpError(410, "This staff link no longer works. Ask the organizer for a new one");
  return entry;
}

/** Check that this scanner may work at this event. */
async function scannerFor(tx: Prisma.TransactionClient, eventId: string, who: Scanner) {
  if ("staffKey" in who) {
    const entry = await staffLinkEntry(tx, who.staffKey);
    if (entry.eventId !== eventId) throw new HttpError(403, "Not assigned to this event");
    return { checkedInByStaffId: entry.id };
  }
  const actor = await tx.user.findUnique({ where: { authId: who.uid } });
  const event = await tx.event.findUnique({ where: { id: eventId }, include: { organizer: true } });
  if (!actor || !event) throw new HttpError(403, "Not authorized to scan this event");
  if (
    actor.role !== "admin" &&
    (actor.role !== "organizer" || event.organizer.userId !== actor.id)
  ) {
    const assignment = await tx.eventStaff.findUnique({
      where: { eventId_userId: { eventId, userId: actor.id } },
    });
    if (!assignment || assignment.revokedAt)
      throw new HttpError(403, "Not assigned as staff for this event");
  }
  return { checkedInByUserId: actor.id };
}
/** Loads who made a check-in, for `checkedInBy`. */
export const checkedInBySelect = {
  staff: { select: { email: true, firstName: true, lastName: true } },
  staffLink: { select: { staffName: true } },
} as const;

/** Who checked a ticket in. Phone-only staff have no email, so fall back to their name. */
export function checkedInBy(
  checkIn?: {
    staff: { email: string; firstName: string | null; lastName: string | null } | null;
    staffLink: { staffName: string | null } | null;
  } | null,
) {
  if (!checkIn) return null;
  const { staff, staffLink } = checkIn;
  if (staffLink) return staffLink.staffName || "Staff";
  return staff?.email || [staff?.firstName, staff?.lastName].filter(Boolean).join(" ") || "Staff";
}

/** A staff link can be forwarded, so it shows only what the gate needs to recognise a guest. */
const contactFor = (who: Scanner, email?: string | null, phone?: string | null) =>
  "staffKey" in who
    ? { attendeeEmail: null, attendeePhone: phone ? `••••${phone.slice(-4)}` : null }
    : { attendeeEmail: email ?? null, attendeePhone: phone ?? null };

/** The guest's name. A staff link gets none when the organizer turned it off. */
function nameFor(
  who: Scanner,
  item: {
    attendeeName: string | null;
    order: { buyerName: string | null; event: Parameters<typeof staffBuyerFields>[0] };
  },
) {
  const shown = staffBuyerFields(item.order.event).some((f) => f.id === "name" && f.showToStaff);
  return "staffKey" in who && !shown ? null : (item.attendeeName ?? item.order.buyerName);
}

/** The day a booking ticket is for. Other events also store a date, but it limits nothing. */
function bookedFor(order: {
  selectedDate: string | null;
  selectedTime: string | null;
  event: { dateType: string };
}) {
  const booking = order.event.dateType === "booking";
  return {
    selectedDate: booking
      ? (/^\d{4}-\d{2}-\d{2}/.exec(order.selectedDate ?? "")?.[0] ?? null)
      : null,
    selectedTime: booking ? order.selectedTime : null,
  };
}
/** A booking ticket can be used on its own day only. */
function isWrongDay(order: Parameters<typeof bookedFor>[0]) {
  const { selectedDate, selectedTime } = bookedFor(order);
  return selectedDate !== null && !isBookedNow(selectedDate, selectedTime);
}
/** Loads a refund that still waits for an admin, for `refundWaiting`. */
export const waitingRefundSelect = {
  where: { refunds: { some: { status: "pending_approval" } } },
  select: { id: true },
} as const;
/** The money was asked back: the ticket stops working until an admin rejects the request. */
export const refundWaiting = (order: { payments: { id: string }[] }) => order.payments.length > 0;

const questionsSelect = {
  buyerFields: true,
  privateDetails: { select: { attendeeQuestions: true, staffBuyerFields: true } },
} as const;

/**
 * The answers the organizer chose to show at the gate, under each question's own words. Other
 * answers can be private and a staff link can be forwarded, so they stay on the server.
 */
export function answersForStaff(
  item: {
    customAnswers: unknown;
    attendeeEmail: string | null;
    attendeePhone: string | null;
    order: {
      buyerEmail: string | null;
      buyerPhone: string | null;
      event: {
        buyerFields: unknown;
        privateDetails: { attendeeQuestions: unknown; staffBuyerFields: unknown } | null;
      };
    };
  },
  withContact = true,
) {
  const { event } = item.order;
  const questions = attendeeQuestionsSchema.safeParse(event.privateDetails?.attendeeQuestions);
  const given = (item.customAnswers ?? {}) as Record<string, string | string[]>;
  const shown: Record<string, string | string[]> = {};
  const show = (label: string, value: string | string[] | null | undefined) => {
    if (!value?.length) return;
    let key = label;
    for (let n = 2; key in shown; n++) key = `${label} (${n})`;
    shown[key] = value;
  };
  const guest = {
    phone: item.attendeePhone ?? item.order.buyerPhone,
    email: item.attendeeEmail ?? item.order.buyerEmail,
    given,
  };
  for (const { id, label, showToStaff } of questions.data ?? [])
    if (showToStaff && label) show(label, given[id]);
  for (const { label, showToStaff, contact, valueOf } of staffBuyerFields(event))
    if (showToStaff && (withContact || !contact)) show(label, valueOf(guest));
  return Object.keys(shown).length ? shown : null;
}

const include = {
  order: {
    include: {
      event: { select: { ...eventDaysSelect, ...questionsSelect } },
      payments: waitingRefundSelect,
    },
  },
  checkIn: { include: checkedInBySelect },
} as const;
type TicketFinder = Pick<Prisma.TransactionClient, "orderItem">;

async function findTicketItem(exec: TicketFinder, ticketCode: string) {
  const exact = await exec.orderItem.findUnique({ where: { ticketCode }, include });
  if (exact) return exact;

  // Order codes are upper case and walk-in codes lower case; staff may type either.
  const upper = ticketCode.toUpperCase();
  for (const typed of [upper, ticketCode.toLowerCase()]) {
    if (typed === ticketCode) continue;
    const match = await exec.orderItem.findUnique({ where: { ticketCode: typed }, include });
    if (match) return match;
  }

  // Older tickets included a UUID after this compact prefix. Keep those QR
  // codes valid while allowing staff to enter the shorter printed ID.
  if (!/^PSK-\d{12}-\d+$/i.test(ticketCode)) return null;
  const matches = await exec.orderItem.findMany({
    where: { ticketCode: { startsWith: `${upper}-` } },
    take: 2,
    include,
  });
  return matches.length === 1 ? matches[0] : null;
}

function checkinApi(row: any, item: any, who: Scanner) {
  // checkedInByStaffId is the secret of that person's link: never send it out.
  // The full ticket has the guest's contact details and private answers.
  const { staff, staffLink, checkedInByStaffId: _secret, orderItem: _ticket, ...fields } = row;
  return {
    ...fields,
    ticketCode: item.ticketCode,
    eventId: item.order.eventId,
    attendeeName: nameFor(who, item),
    ...contactFor(
      who,
      item.attendeeEmail ?? item.order.buyerEmail,
      item.attendeePhone ?? item.order.buyerPhone,
    ),
    ticketType: item.tierName,
    unitPriceKip: item.unitPriceKip ?? 0,
    customAnswers: answersForStaff(item),
    checkedInBy: checkedInBy({ staff, staffLink }),
  };
}
export async function scanTicket(body: CreateCheckinBody, who: Scanner) {
  return db.$transaction(async (tx) => {
    // Authorize the requested event before revealing anything about a ticket code.
    const scanner = await scannerFor(tx, body.eventId, who);
    const item = await findTicketItem(tx, body.ticketCode);
    if (!item) throw new HttpError(404, "Ticket not found");
    if (body.eventId !== item.order.eventId)
      throw new HttpError(409, "Ticket belongs to another event");
    // Lock and re-read before deciding; payment/refund may have changed its state.
    await tx.$queryRaw`SELECT id FROM "OrderItem" WHERE id = ${item.id}::uuid FOR UPDATE`;
    const current = await tx.orderItem.findUniqueOrThrow({ where: { id: item.id }, include });
    if (current.order.status !== "confirmed")
      throw new HttpError(409, "This ticket has not been paid for");
    if (current.status === "void" || current.status === "refunded" || current.status === "pending")
      throw new HttpError(409, "Ticket is not valid");
    const existing = await tx.checkIn.findUnique({
      where: { orderItemId: item.id },
      include: checkedInBySelect,
    });
    if (existing)
      return {
        status: "already_checked_in" as const,
        // Lets the scanner recognise its own check-in when the first reply was lost.
        checkedInByYou:
          "checkedInByStaffId" in scanner
            ? existing.checkedInByStaffId === scanner.checkedInByStaffId
            : existing.checkedInByUserId === scanner.checkedInByUserId,
        checkIn: checkinApi(existing, current, who),
      };
    if (current.status !== "valid") throw new HttpError(409, "Ticket has already been used");
    if (refundWaiting(current.order))
      throw new HttpError(409, "A refund was requested for this ticket, so it cannot be used");
    if (isWrongDay(current.order))
      throw new HttpError(
        409,
        `This ticket is booked for ${bookedFor(current.order).selectedDate!.split("-").reverse().join("/")}, not today`,
      );
    const opensOn = checkInOpensOn(current.order.event);
    if (opensOn)
      throw new HttpError(
        409,
        `Check-in opens on the event day, ${opensOn.split("-").reverse().join("/")}`,
      );
    const endedOn = checkInEndedOn(current.order.event);
    if (endedOn)
      throw new HttpError(
        409,
        `This event ended on ${endedOn.split("-").reverse().join("/")}. Check-in is closed`,
      );
    const row = await tx.checkIn.create({
      data: { orderItemId: item.id, ...scanner, gate: body.gate, note: body.note },
      include: checkedInBySelect,
    });
    await tx.orderItem.update({ where: { id: item.id }, data: { status: "checked_in" } });
    return { status: "checked_in" as const, checkIn: checkinApi(row, current, who) };
  });
}
export async function listCheckins(eventId: string, who: Scanner) {
  await scannerFor(db, eventId, who);
  const rows = await db.checkIn.findMany({
    where: { orderItem: { order: { eventId } } },
    include: {
      ...checkedInBySelect,
      orderItem: { include: { order: { include: { event: { select: questionsSelect } } } } },
    },
    orderBy: { checkedInAt: "desc" },
  });
  return rows.map((row) => checkinApi(row, row.orderItem, who));
}
/** Pass the event being scanned so "no access" and "ticket for another event" stay apart. */
export async function lookupTicket(ticketCode: string, who: Scanner, eventId?: string) {
  if (eventId) await scannerFor(db, eventId, who);
  const item = await findTicketItem(db, ticketCode);
  if (!item) return null;
  if (eventId && item.order.eventId !== eventId)
    throw new HttpError(409, "Ticket belongs to another event");
  if (!eventId) await scannerFor(db, item.order.eventId, who);
  // Guests who bought together: which ticket this is, and how many are already inside.
  const group = await db.orderItem.findMany({
    where: { orderId: item.orderId, status: { in: ["valid", "checked_in"] } },
    select: { ticketCode: true, status: true },
  });
  group.sort((a, b) => a.ticketCode.localeCompare(b.ticketCode, "en", { numeric: true }));
  return {
    ticketCode: item.ticketCode,
    itemStatus: item.status,
    orderStatus: item.order.status,
    eventId: item.order.eventId,
    eventTitle: item.order.eventTitle,
    orderCreatedAt: item.order.createdAt,
    tierName: item.tierName,
    unitPriceKip: item.unitPriceKip,
    attendeeName: nameFor(who, item),
    ...contactFor(
      who,
      item.attendeeEmail ?? item.order.buyerEmail,
      item.attendeePhone ?? item.order.buyerPhone,
    ),
    customAnswers: answersForStaff(item),
    // Fast mode stops for these. A phone number or email needs nothing done at the gate.
    mustRead: answersForStaff(item, false) !== null,
    alreadyCheckedIn: !!item.checkIn,
    checkedInAt: item.checkIn?.checkedInAt ?? null,
    ...bookedFor(item.order),
    refundWaiting: refundWaiting(item.order),
    wrongDay: isWrongDay(item.order),
    opensOn: checkInOpensOn(item.order.event),
    endedOn: checkInEndedOn(item.order.event),
    group: {
      position: group.findIndex((ticket) => ticket.ticketCode === item.ticketCode) + 1,
      total: group.length,
      checkedIn: group.filter((ticket) => ticket.status === "checked_in").length,
    },
    checkedInBy: checkedInBy(item.checkIn),
    gate: item.checkIn?.gate ?? null,
  };
}
