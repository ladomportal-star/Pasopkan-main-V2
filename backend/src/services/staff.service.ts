import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { staffLinkEntry, type Scanner } from "./checkin.service.ts";
import { staffBuyerFields } from "./event-registration.ts";
import { refWhere } from "./event.service.ts";
import type { Prisma } from "../lib/prisma.ts";
import { attendeeQuestionsSchema } from "../validators/event.validator.ts";

async function managerFor(tx: Prisma.TransactionClient, eventId: string, uid: string) {
  const [actor, event] = await Promise.all([
    tx.user.findUnique({ where: { authId: uid } }),
    tx.event.findUnique({ where: { id: eventId }, include: { organizer: true } }),
  ]);
  if (!event) throw new HttpError(404, "Event not found");
  if (
    !actor ||
    (actor.role !== "admin" && (actor.role !== "organizer" || event.organizer.userId !== actor.id))
  )
    throw new HttpError(403, "Only this event's organizer or an admin may manage staff");
  return actor;
}

const staffAnswersSelect = {
  buyerFields: true,
  privateDetails: { select: { attendeeQuestions: true, staffBuyerFields: true } },
} as const;

/** What this event asks its guests, and which answers its staff may see. The standard details use
 *  ids such as "buyer:age", apart from the ids of the organizer's own questions. */
async function staffQuestions(tx: Prisma.TransactionClient, eventId: string) {
  const event = await tx.event.findUniqueOrThrow({
    where: { id: eventId },
    select: staffAnswersSelect,
  });
  const own = attendeeQuestionsSchema.safeParse(event.privateDetails?.attendeeQuestions).data ?? [];
  const standard = staffBuyerFields(event).map(({ id, label, showToStaff }) => ({
    id: `buyer:${id}`,
    label,
    showToStaff,
  }));
  return {
    own,
    standard,
    list: [
      // Staff always see the name: they check it with the guest.
      { id: "buyer:name", label: "Name / ຊື່", showToStaff: true, locked: true },
      ...standard,
      ...own
        .filter((q) => q.label)
        .map(({ id, label, showToStaff }) => ({ id, label, showToStaff: showToStaff === true })),
    ],
  };
}

export async function listStaffQuestions(eventId: string, uid: string) {
  await managerFor(db, eventId, uid);
  return (await staffQuestions(db, eventId)).list;
}

/** Let staff see one answer, or not. Guests see no change, so a live event stays live and needs no
 *  new review. */
export async function setStaffQuestion(
  eventId: string,
  questionId: string,
  showToStaff: boolean,
  uid: string,
) {
  return db.$transaction(async (tx) => {
    const actor = await managerFor(tx, eventId, uid);
    // The same lock an event edit takes, so neither overwrites the other's questions.
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId}::uuid FOR UPDATE`;
    const { own, standard } = await staffQuestions(tx, eventId);
    const change = <T extends { id: string }>(list: T[]) =>
      list.map((q) => (q.id === questionId ? { ...q, showToStaff } : q));
    let data;
    if (standard.some((q) => q.id === questionId))
      data = {
        staffBuyerFields: change(standard)
          .filter((q) => q.showToStaff)
          .map((q) => q.id.replace("buyer:", "")),
      };
    else if (own.some((q) => q.id === questionId)) data = { attendeeQuestions: change(own) };
    else throw new HttpError(404, "Question not found");
    await tx.eventPrivateDetails.upsert({
      where: { eventId },
      create: { ...data, eventId },
      update: data,
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "event.staff.question_changed",
        entityType: "Event",
        entityId: eventId,
        metadata: { questionId, showToStaff },
      },
    });
    return (await staffQuestions(tx, eventId)).list;
  });
}

export async function listEventStaff(eventId: string, uid: string) {
  await managerFor(db, eventId, uid);
  return db.eventStaff.findMany({
    where: { eventId, revokedAt: null },
    include: { user: { select: { id: true, authEmail: true, firstName: true, lastName: true } } },
    orderBy: { assignedAt: "desc" },
  });
}

/** Add staff by name. They need no account: the link made from this entry's id is their pass. */
export async function assignEventStaff(
  eventId: string,
  name: string,
  gateLabel: string | undefined,
  uid: string,
) {
  const staffName = name.trim().replace(/\s+/g, " ");
  return db.$transaction(async (tx) => {
    const actor = await managerFor(tx, eventId, uid);
    const duplicate = await tx.eventStaff.findFirst({
      where: { eventId, revokedAt: null, staffName: { equals: staffName, mode: "insensitive" } },
    });
    if (duplicate)
      throw new HttpError(409, "A staff entry with this name already exists for this event");
    const entry = await tx.eventStaff.create({
      data: {
        eventId,
        userId: null,
        staffName,
        gateLabel: gateLabel?.trim() || null,
        assignedByUserId: actor.id,
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "event.staff.pending_added",
        entityType: "EventStaff",
        entityId: entry.id,
        metadata: { eventId, staffName },
      },
    });
    return { ...entry, user: null };
  });
}

export async function revokeEventStaff(eventId: string, staffRef: string, uid: string) {
  return db.$transaction(async (tx) => {
    const actor = await managerFor(tx, eventId, uid);
    const assignment = await tx.eventStaff.findFirst({
      where: { eventId, OR: [{ id: staffRef }, { userId: staffRef }] },
    });
    if (!assignment || assignment.revokedAt)
      throw new HttpError(404, "Active staff assignment not found");
    const revoked = await tx.eventStaff.update({
      where: { id: assignment.id },
      data: { revokedAt: new Date() },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "event.staff.revoked",
        entityType: "EventStaff",
        entityId: assignment.id,
        metadata: { eventId, userId: assignment.userId, staffName: assignment.staffName },
      },
    });
    return revoked;
  });
}

/** Events this scanner may scan: a staff link opens its own event only. For an account, pass an event (id or address name) to check just that one. */
export async function listScannerEvents(who: Scanner, event?: string) {
  if ("staffKey" in who) {
    const entry = await staffLinkEntry(db, who.staffKey);
    if (!entry.openedAt)
      await db.eventStaff.updateMany({
        where: { id: entry.id, openedAt: null },
        data: { openedAt: new Date() },
      });
    const own = await db.event.findUniqueOrThrow({
      where: { id: entry.eventId },
      select: { id: true, slug: true, title: true, status: true, startDate: true, venueName: true },
    });
    return [{ ...own, staffName: entry.staffName, gateLabel: entry.gateLabel || entry.staffName }];
  }
  const { uid } = who;
  const actor = await db.user.findUnique({ where: { authId: uid } });
  if (!actor) return [];
  const only = event ? refWhere(event) : {};
  const events = await db.event.findMany({
    where:
      actor.role === "admin"
        ? only
        : {
            ...only,
            OR: [
              ...(actor.role === "organizer" ? [{ organizer: { userId: actor.id } }] : []),
              { staffAssignments: { some: { userId: actor.id, revokedAt: null } } },
            ],
          },
    select: {
      id: true,
      slug: true,
      title: true,
      status: true,
      startDate: true,
      venueName: true,
      staffAssignments: {
        where: { userId: actor.id, revokedAt: null },
        select: { gateLabel: true, staffName: true },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return events.map(({ staffAssignments, ...event }) => ({
    ...event,
    staffName: staffAssignments[0]?.staffName ?? null,
    gateLabel: staffAssignments[0]?.gateLabel || staffAssignments[0]?.staffName || null,
  }));
}
