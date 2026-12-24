import { db } from "../config/database.ts";
import type { Prisma } from "../lib/prisma.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { activeAdminUids, createNotification } from "./notification.service.ts";
import { alertAdmins, clip } from "./admin-alert.service.ts";

/**
 * New time slots an organizer asks to add to a live booking event. The event keeps selling its
 * current slots; the new ones go on sale only after an admin approves them.
 */
export interface SlotRequest {
  slots: Array<{ time: string; capacity: number }>;
  /** Existing slots to take off sale from today on. */
  removeSlots?: string[];
  status: "pending" | "approved" | "rejected";
  requestedAt: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

const keyFor = (eventId: string) => `booking_slot_request:${eventId}`;
const KEY_PREFIX = "booking_slot_request:";
const liveStates = ["published", "sold_out"];
const laosToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

function asRequest(data: unknown): SlotRequest | null {
  return data && typeof data === "object" && !Array.isArray(data) ? (data as SlotRequest) : null;
}

async function ownedBookingEvent(eventId: string, uid: string) {
  const [actor, event] = await Promise.all([
    db.user.findUnique({ where: { authId: uid }, select: { id: true, role: true } }),
    db.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        status: true,
        dateType: true,
        organizer: { select: { userId: true } },
        dates: { select: { date: true, timeSlots: true } },
      },
    }),
  ]);
  if (!actor || !event || (actor.role !== "admin" && event.organizer.userId !== actor.id))
    throw new HttpError(403, "Not authorized to manage this event");
  return { actor, event };
}

/** Slots that still have upcoming paid or held bookings; those must be moved first. */
async function bookedSlots(
  client: Prisma.TransactionClient | typeof db,
  eventId: string,
  times: string[],
): Promise<string[]> {
  if (!times.length) return [];
  const today = laosToday();
  const orders = await client.order.findMany({
    where: {
      eventId,
      selectedTime: { in: times },
      OR: [{ status: "confirmed" }, { status: "pending", expiresAt: { gt: new Date() } }],
    },
    select: { selectedDate: true, selectedTime: true },
  });
  return [
    ...new Set(
      orders
        .filter((o) => (o.selectedDate ?? "").slice(0, 10) >= today)
        .map((o) => o.selectedTime!),
    ),
  ].sort();
}

/** The slots on sale from today on. Past days keep slots that were removed later. */
function slotsOf(dates: Array<{ date: Date; timeSlots: Prisma.JsonValue }>) {
  const today = laosToday();
  return new Set(
    dates
      .filter((d) => d.date.toISOString().slice(0, 10) >= today)
      .flatMap((d) => (Array.isArray(d.timeSlots) ? (d.timeSlots as string[]) : [])),
  );
}

export async function getSlotRequest(eventId: string, uid: string) {
  await ownedBookingEvent(eventId, uid);
  const row = await db.siteSetting.findUnique({ where: { id: keyFor(eventId) } });
  return { request: asRequest(row?.data) };
}

/** Organizer asks for new slots. Replaces any earlier request that is still waiting. */
export async function requestNewSlots(
  eventId: string,
  uid: string,
  slots: Array<{ time: string; capacity: number }>,
  removeSlots: string[] = [],
) {
  const { actor, event } = await ownedBookingEvent(eventId, uid);
  if (event.dateType !== "booking") throw new HttpError(409, "Only booking events have time slots");
  if (!liveStates.includes(event.status))
    throw new HttpError(409, "Edit the event itself until it is published");
  const existing = slotsOf(event.dates);
  const unique = new Map(slots.map((slot) => [slot.time, slot]));
  const fresh = [...unique.values()].filter((slot) => !existing.has(slot.time));
  const removing = [...new Set(removeSlots)].filter((time) => existing.has(time)).sort();
  if (!fresh.length && !removing.length)
    throw new HttpError(400, slots.length ? "These time slots already exist" : "Nothing to change");
  if (removing.length && existing.size - removing.length < 1)
    throw new HttpError(409, "Keep at least one time slot");
  const booked = await bookedSlots(db, eventId, removing);
  if (booked.length)
    throw new HttpError(
      409,
      `${booked.join(", ")} still has upcoming bookings. Move them to another time first.`,
    );
  const request: SlotRequest = {
    slots: fresh.sort((a, b) => a.time.localeCompare(b.time)),
    ...(removing.length ? { removeSlots: removing } : {}),
    status: "pending",
    requestedAt: new Date().toISOString(),
  };
  const summary = [
    request.slots.length ? `add ${request.slots.map((s) => s.time).join(", ")}` : "",
    removing.length ? `remove ${removing.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  const summaryLo = [
    request.slots.length ? `ເພີ່ມ ${request.slots.map((s) => s.time).join(", ")}` : "",
    removing.length ? `ລຶບ ${removing.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("; ");
  await db.$transaction(async (tx) => {
    await tx.siteSetting.upsert({
      where: { id: keyFor(eventId) },
      create: { id: keyFor(eventId), data: request as unknown as Prisma.InputJsonValue },
      update: { data: request as unknown as Prisma.InputJsonValue },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "booking.slot_request",
        entityType: "Event",
        entityId: eventId,
        metadata: { slots: request.slots.map((s) => s.time), removeSlots: removing },
      },
    });
    const admins = await activeAdminUids(tx);
    await Promise.all(
      admins.map((adminUid) =>
        createNotification(
          adminUid,
          {
            type: "noted",
            title: "Time slot changes to review",
            titleLo: "ມີຄຳຂໍປ່ຽນຮອບເວລາ ລໍຖ້າກວດສອບ",
            message: `“${event.title}” asks to ${summary}.`,
            messageLo: `“${event.title}” ຂໍ${summaryLo}.`,
            data: { eventId, status: "pending_review" },
          },
          tx,
        ),
      ),
    );
  });
  void alertAdmins(`Time slot changes to review: "${clip(event.title)}".`);
  return { request };
}

/** Organizer withdraws a request that is still waiting. */
export async function cancelSlotRequest(eventId: string, uid: string) {
  await ownedBookingEvent(eventId, uid);
  await db.siteSetting.deleteMany({ where: { id: keyFor(eventId) } });
  return { request: null };
}

export async function listPendingSlotRequests() {
  const rows = await db.siteSetting.findMany({ where: { id: { startsWith: KEY_PREFIX } } });
  const pending = rows
    .map((row) => ({ eventId: row.id.slice(KEY_PREFIX.length), request: asRequest(row.data) }))
    .filter((row) => row.request?.status === "pending");
  const events = await db.event.findMany({
    where: { id: { in: pending.map((row) => row.eventId) } },
    select: {
      id: true,
      title: true,
      status: true,
      organizer: { select: { name: true } },
      dates: { select: { date: true, timeSlots: true } },
    },
  });
  const byId = new Map(events.map((event) => [event.id, event]));
  return {
    requests: pending
      .filter((row) => byId.has(row.eventId))
      .map((row) => {
        const event = byId.get(row.eventId)!;
        return {
          eventId: row.eventId,
          eventTitle: event.title,
          eventStatus: event.status,
          organizerName: event.organizer.name,
          currentSlots: [...slotsOf(event.dates)].sort(),
          ...row.request!,
        };
      })
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)),
  };
}

/**
 * Admin decision. Approving adds the slots to every booking day from today on and sets their
 * capacity; past days stay as they were.
 */
export async function reviewSlotRequest(
  eventId: string,
  uid: string,
  decision: { approve: boolean; reason?: string },
) {
  const reviewer = await db.user.findUnique({ where: { authId: uid }, select: { id: true } });
  if (!reviewer) throw new HttpError(403, "Admin access required");
  if (!decision.approve && !decision.reason?.trim())
    throw new HttpError(400, "Give a reason when rejecting");
  return db.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<Array<{ data: unknown }>>`
      SELECT data FROM "SiteSetting" WHERE id = ${keyFor(eventId)} FOR UPDATE`;
    const request = asRequest(locked?.data);
    if (!request || request.status !== "pending")
      throw new HttpError(409, "There is no waiting slot request for this event");
    const event = await tx.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        status: true,
        organizer: { select: { user: { select: { authId: true } } } },
        privateDetails: { select: { bookingSlotCapacities: true } },
      },
    });
    if (!event) throw new HttpError(404, "Event not found");
    if (decision.approve) {
      if (!liveStates.includes(event.status))
        throw new HttpError(409, "The event is no longer live");
      const days = await tx.eventDate.findMany({
        where: { eventId, date: { gte: new Date(`${laosToday()}T00:00:00Z`) } },
      });
      if (!days.length) throw new HttpError(409, "The event has no booking days left");
      const added = request.slots.map((s) => s.time);
      const removed = request.removeSlots ?? [];
      const booked = await bookedSlots(tx, eventId, removed);
      if (booked.length)
        throw new HttpError(
          409,
          `${booked.join(", ")} has upcoming bookings now; ask the organizer to move them first`,
        );
      for (const day of days) {
        const current = Array.isArray(day.timeSlots) ? (day.timeSlots as string[]) : [];
        const next = [...new Set([...current, ...added])]
          .filter((time) => !removed.includes(time))
          .sort();
        await tx.eventDate.update({ where: { id: day.id }, data: { timeSlots: next } });
      }
      const caps = event.privateDetails?.bookingSlotCapacities;
      const capacities = {
        ...(caps && typeof caps === "object" && !Array.isArray(caps) ? caps : {}),
        ...Object.fromEntries(request.slots.map((s) => [s.time, s.capacity])),
      };
      await tx.eventPrivateDetails.upsert({
        where: { eventId },
        create: { eventId, bookingSlotCapacities: capacities },
        update: { bookingSlotCapacities: capacities },
      });
    }
    const reviewed: SlotRequest = {
      ...request,
      status: decision.approve ? "approved" : "rejected",
      reviewedAt: new Date().toISOString(),
      ...(decision.approve ? {} : { rejectionReason: decision.reason!.trim() }),
    };
    await tx.siteSetting.update({
      where: { id: keyFor(eventId) },
      data: { data: reviewed as unknown as Prisma.InputJsonValue },
    });
    await tx.auditLog.create({
      data: {
        actorId: reviewer.id,
        action: decision.approve
          ? "booking.slot_request_approved"
          : "booking.slot_request_rejected",
        entityType: "Event",
        entityId: eventId,
        metadata: {
          slots: request.slots.map((s) => s.time),
          removeSlots: request.removeSlots ?? [],
        },
      },
    });
    const times = [
      ...request.slots.map((s) => `+${s.time}`),
      ...(request.removeSlots ?? []).map((t) => `-${t}`),
    ].join(", ");
    const ownerUid = event.organizer.user.authId;
    if (ownerUid)
      await createNotification(
        ownerUid,
        {
          type: decision.approve ? "verified" : "system",
          topic: "eventStatus",
          title: decision.approve ? "Time slot changes approved" : "Time slot changes not approved",
          titleLo: decision.approve
            ? "ການປ່ຽນຮອບເວລາຜ່ານການອະນຸມັດ"
            : "ການປ່ຽນຮອບເວລາບໍ່ຜ່ານການອະນຸມັດ",
          message: decision.approve
            ? `Time slots changed on “${event.title}” (${times}).`
            : `Time slot changes (${times}) for “${event.title}” were not approved. Reason: ${decision.reason}`,
          messageLo: decision.approve
            ? `ປ່ຽນຮອບເວລາຂອງ “${event.title}” ແລ້ວ (${times}).`
            : `ການປ່ຽນຮອບ (${times}) ຂອງ “${event.title}” ບໍ່ຜ່ານການອະນຸມັດ. ເຫດຜົນ: ${decision.reason}`,
          data: { eventId, status: decision.approve ? "approved" : "rejected" },
        },
        tx,
      );
    return { request: reviewed };
  });
}
