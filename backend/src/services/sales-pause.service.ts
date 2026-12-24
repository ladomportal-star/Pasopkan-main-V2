import { db } from "../config/database.ts";
import type { Prisma } from "../lib/prisma.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { activeAdminUids, createNotification } from "./notification.service.ts";
import { alertAdmins, clip } from "./admin-alert.service.ts";

/**
 * A pause in the ticket sales of a live event. Admins can pause any event. Organizers can only ask,
 * for a booking event: it stays on sale until an admin approves, and they open sales again without
 * a review. A pause an admin made is opened again by an admin.
 */
export interface SalesPauseRequest {
  reason: string;
  status: "pending" | "approved" | "rejected";
  requestedAt: string;
  reviewedAt?: string;
  rejectionReason?: string;
  /** An admin paused it without a request. */
  byAdmin?: boolean;
}

const KEY_PREFIX = "sales_pause_request:";
const keyFor = (eventId: string) => `${KEY_PREFIX}${eventId}`;
const liveStates = ["published", "sold_out"];
const json = (request: SalesPauseRequest) => request as unknown as Prisma.InputJsonValue;
const asRequest = (data: unknown) =>
  data && typeof data === "object" && !Array.isArray(data) ? (data as SalesPauseRequest) : null;

async function managedEvent(client: Prisma.TransactionClient, eventId: string, uid: string) {
  const [actor, event] = await Promise.all([
    client.user.findUnique({ where: { authId: uid }, select: { id: true, role: true } }),
    client.event.findUnique({
      where: { id: eventId },
      select: {
        id: true,
        title: true,
        status: true,
        dateType: true,
        salesPausedAt: true,
        organizer: { select: { userId: true, user: { select: { authId: true } } } },
      },
    }),
  ]);
  if (!actor || !event || (actor.role !== "admin" && event.organizer.userId !== actor.id))
    throw new HttpError(403, "Not authorized to manage this event");
  return { actor, event };
}

/** The lock checkout takes too, so a pause and an order never cross. */
const lockEvent = (tx: Prisma.TransactionClient, eventId: string) =>
  tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;

async function tellAdmins(
  tx: Prisma.TransactionClient,
  notice: Omit<Parameters<typeof createNotification>[1], "type">,
) {
  const admins = await activeAdminUids(tx);
  await Promise.all(admins.map((uid) => createNotification(uid, { type: "noted", ...notice }, tx)));
}

async function tellOrganizer(
  tx: Prisma.TransactionClient,
  event: { organizer: { user: { authId: string | null } } },
  notice: Parameters<typeof createNotification>[1],
) {
  const { authId } = event.organizer.user;
  if (authId) await createNotification(authId, notice, tx);
}

export async function getSalesPause(eventId: string, uid: string) {
  const { event } = await managedEvent(db, eventId, uid);
  const row = await db.siteSetting.findUnique({ where: { id: keyFor(eventId) } });
  return { paused: event.salesPausedAt !== null, request: asRequest(row?.data) };
}

/** Organizer asks to pause. Replaces an earlier request that is still waiting. */
export async function requestSalesPause(eventId: string, uid: string, reason: string) {
  const request: SalesPauseRequest = {
    reason,
    status: "pending",
    requestedAt: new Date().toISOString(),
  };
  const title = await db.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { actor, event } = await managedEvent(tx, eventId, uid);
    if (event.dateType !== "booking")
      throw new HttpError(409, "Only booking events can pause ticket sales");
    if (!liveStates.includes(event.status)) throw new HttpError(409, "The event is not live");
    if (event.salesPausedAt) throw new HttpError(409, "Ticket sales are already paused");
    await tx.siteSetting.upsert({
      where: { id: keyFor(eventId) },
      create: { id: keyFor(eventId), data: json(request) },
      update: { data: json(request) },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "event.sales_pause_requested",
        entityType: "Event",
        entityId: eventId,
        metadata: { reason },
      },
    });
    await tellAdmins(tx, {
      title: "Request to pause ticket sales",
      titleLo: "ມີຄຳຂໍຢຸດຂາຍປີ້ຊົ່ວຄາວ ລໍຖ້າກວດສອບ",
      message: `“${event.title}” asks to pause ticket sales. Reason: ${reason}`,
      messageLo: `“${event.title}” ຂໍຢຸດຂາຍປີ້ຊົ່ວຄາວ. ເຫດຜົນ: ${reason}`,
      data: { eventId, status: "pending_review" },
    });
    return event.title;
  });
  void alertAdmins(`Request to pause ticket sales: "${clip(title)}".`);
  return { paused: false, request };
}

/** Organizer opens sales again, or withdraws a request that is still waiting. */
export async function endSalesPause(eventId: string, uid: string) {
  await db.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { actor, event } = await managedEvent(tx, eventId, uid);
    const row = await tx.siteSetting.findUnique({ where: { id: keyFor(eventId) } });
    // An admin only opens paused sales. The organizer may have opened them first and asked again
    // since, and that new request must not disappear.
    if (!event.salesPausedAt && event.organizer.userId !== actor.id)
      throw new HttpError(409, "Ticket sales are already open");
    if (!event.salesPausedAt && !row) return;
    if (event.salesPausedAt && asRequest(row?.data)?.byAdmin && actor.role !== "admin")
      throw new HttpError(403, "An admin paused these sales; ask the Pasopkan team to open them");
    await tx.siteSetting.deleteMany({ where: { id: keyFor(eventId) } });
    if (event.salesPausedAt) {
      await tx.event.update({ where: { id: eventId }, data: { salesPausedAt: null } });
      const notice = {
        title: "Ticket sales are open again",
        titleLo: "ເປີດຂາຍປີ້ຄືນແລ້ວ",
        message: `“${event.title}” is on sale again.`,
        messageLo: `“${event.title}” ເປີດຂາຍປີ້ຄືນແລ້ວ.`,
        data: { eventId },
      };
      if (actor.role === "admin")
        await tellOrganizer(tx, event, { type: "verified", ...notice, topic: "eventStatus" });
      else await tellAdmins(tx, notice);
    }
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: event.salesPausedAt ? "event.sales_reopened" : "event.sales_pause_withdrawn",
        entityType: "Event",
        entityId: eventId,
      },
    });
  });
  return { paused: false, request: null };
}

/** Admin pauses any live event at once. Replaces an organizer's waiting request. */
export async function pauseSalesByAdmin(eventId: string, uid: string, reason: string) {
  const now = new Date();
  const request: SalesPauseRequest = {
    reason,
    status: "approved",
    requestedAt: now.toISOString(),
    byAdmin: true,
  };
  await db.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const { actor, event } = await managedEvent(tx, eventId, uid);
    if (actor.role !== "admin") throw new HttpError(403, "Admin access required");
    if (!liveStates.includes(event.status)) throw new HttpError(409, "The event is not live");
    if (event.salesPausedAt) throw new HttpError(409, "Ticket sales are already paused");
    await tx.event.update({ where: { id: eventId }, data: { salesPausedAt: now } });
    await tx.siteSetting.upsert({
      where: { id: keyFor(eventId) },
      create: { id: keyFor(eventId), data: json(request) },
      update: { data: json(request) },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "event.sales_paused",
        entityType: "Event",
        entityId: eventId,
        metadata: { reason, byAdmin: true },
      },
    });
    await tellOrganizer(tx, event, {
      type: "system",
      topic: "eventStatus",
      title: "Ticket sales were paused",
      titleLo: "ປີ້ຖືກຢຸດຂາຍຊົ່ວຄາວ",
      message: `The Pasopkan team paused ticket sales of “${event.title}”. Reason: ${reason}`,
      messageLo: `ທີມງານ Pasopkan ຢຸດຂາຍປີ້ “${event.title}” ຊົ່ວຄາວ. ເຫດຜົນ: ${reason}`,
      data: { eventId },
    });
  });
  return { paused: true, request };
}

export async function listPendingSalesPauses() {
  const rows = await db.siteSetting.findMany({ where: { id: { startsWith: KEY_PREFIX } } });
  const pending = new Map(
    rows.flatMap((row) => {
      const request = asRequest(row.data);
      return request?.status === "pending"
        ? [[row.id.slice(KEY_PREFIX.length), request] as const]
        : [];
    }),
  );
  const events = await db.event.findMany({
    where: { id: { in: [...pending.keys()] }, status: { in: ["published", "sold_out"] } },
    select: { id: true, title: true, organizer: { select: { name: true } } },
  });
  return {
    requests: events
      .map((event) => ({
        eventId: event.id,
        eventTitle: event.title,
        organizerName: event.organizer.name,
        ...pending.get(event.id)!,
      }))
      .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)),
  };
}

/** Admin decision. Approving stops new orders; tickets already sold keep working. */
export async function reviewSalesPause(
  eventId: string,
  uid: string,
  decision: { approve: boolean; reason?: string },
) {
  const { approve } = decision;
  const rejectionReason = decision.reason?.trim();
  if (!approve && !rejectionReason) throw new HttpError(400, "Give a reason when rejecting");
  return db.$transaction(async (tx) => {
    await lockEvent(tx, eventId);
    const reviewer = await tx.user.findUnique({ where: { authId: uid }, select: { id: true } });
    if (!reviewer) throw new HttpError(403, "Admin access required");
    const row = await tx.siteSetting.findUnique({ where: { id: keyFor(eventId) } });
    const request = asRequest(row?.data);
    if (request?.status !== "pending")
      throw new HttpError(409, "There is no waiting pause request for this event");
    const event = await tx.event.findUnique({
      where: { id: eventId },
      select: {
        title: true,
        status: true,
        dateType: true,
        organizer: { select: { user: { select: { authId: true } } } },
      },
    });
    if (!event) throw new HttpError(404, "Event not found");
    if (approve) {
      if (!liveStates.includes(event.status) || event.dateType !== "booking")
        throw new HttpError(409, "The event is no longer live");
      await tx.event.update({ where: { id: eventId }, data: { salesPausedAt: new Date() } });
    }
    const reviewed: SalesPauseRequest = {
      ...request,
      status: approve ? "approved" : "rejected",
      reviewedAt: new Date().toISOString(),
      ...(approve ? {} : { rejectionReason }),
    };
    await tx.siteSetting.update({ where: { id: keyFor(eventId) }, data: { data: json(reviewed) } });
    await tx.auditLog.create({
      data: {
        actorId: reviewer.id,
        action: approve ? "event.sales_paused" : "event.sales_pause_rejected",
        entityType: "Event",
        entityId: eventId,
        metadata: { reason: request.reason, ...(approve ? {} : { rejectionReason }) },
      },
    });
    await tellOrganizer(tx, event, {
      type: approve ? "verified" : "system",
      topic: "eventStatus",
      title: approve ? "Ticket sales are paused" : "Pause request not approved",
      titleLo: approve ? "ຢຸດຂາຍປີ້ຊົ່ວຄາວແລ້ວ" : "ຄຳຂໍຢຸດຂາຍປີ້ບໍ່ຜ່ານການອະນຸມັດ",
      message: approve
        ? `“${event.title}” is not selling tickets now. Open sales again when you are ready.`
        : `“${event.title}” is still on sale. Reason: ${rejectionReason}`,
      messageLo: approve
        ? `“${event.title}” ຢຸດຂາຍປີ້ແລ້ວ. ທ່ານເປີດຂາຍຄືນໄດ້ທຸກເວລາ.`
        : `“${event.title}” ຍັງເປີດຂາຍຢູ່. ເຫດຜົນ: ${rejectionReason}`,
      data: { eventId, status: approve ? "approved" : "rejected" },
    });
    return { paused: approve, request: reviewed };
  });
}
