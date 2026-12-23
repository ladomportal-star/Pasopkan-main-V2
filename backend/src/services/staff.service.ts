import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { refWhere } from "./event.service.ts";
import type { Prisma } from "../lib/prisma.ts";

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

export async function listEventStaff(eventId: string, uid: string) {
  await managerFor(db, eventId, uid);
  return db.eventStaff.findMany({
    where: { eventId, revokedAt: null },
    include: { user: { select: { id: true, authEmail: true, firstName: true, lastName: true } } },
    orderBy: { assignedAt: "desc" },
  });
}

/** Add staff by name. Names are not unique, so a name alone never gives an account access:
 *  the account that opens this entry's link first (claimStaffLink) becomes this staff member. */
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

/** Open a staff link. The entry's random id is the secret in the link; the first account to
 *  open it is bound to it, and to that one event only. */
export async function claimStaffLink(assignmentId: string, uid: string) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "EventStaff" WHERE id = ${assignmentId}::uuid FOR UPDATE`;
    const [entry, actor] = await Promise.all([
      tx.eventStaff.findUnique({
        where: { id: assignmentId },
        include: { event: { include: { organizer: true } } },
      }),
      tx.user.findUnique({ where: { authId: uid } }),
    ]);
    if (!actor) throw new HttpError(403, "Sign in with an account to do this");
    if (!entry || entry.revokedAt)
      throw new HttpError(404, "This staff link no longer works. Ask the organizer for a new one");
    const { eventId } = entry;
    // An organizer or admin trying the link must not use it up.
    if (entry.event.organizer.userId === actor.id || actor.role === "admin") return { eventId };
    if (entry.userId === actor.id) return { eventId };
    if (entry.userId) throw new HttpError(409, "This staff link is used by another account");

    const previous = await tx.eventStaff.findUnique({
      where: { eventId_userId: { eventId, userId: actor.id } },
    });
    // Already staff here through another link: leave this one for someone else.
    if (previous && !previous.revokedAt) return { eventId };
    // Removed before and added again: one account may hold only one entry per event.
    if (previous)
      await tx.eventStaff.update({ where: { id: previous.id }, data: { userId: null } });
    await tx.eventStaff.update({ where: { id: entry.id }, data: { userId: actor.id } });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "event.staff.link_claimed",
        entityType: "EventStaff",
        entityId: entry.id,
        metadata: { eventId, staffName: entry.staffName },
      },
    });
    return { eventId };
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

/** Events this account may scan; pass an event (id or address name) to check just that one. */
export async function listScannerEvents(uid: string, event?: string) {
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
    gateLabel: staffAssignments[0]?.gateLabel || staffAssignments[0]?.staffName || null,
  }));
}
