import { db } from "../config/database.ts";
import type { Prisma } from "../lib/prisma.ts";
import { Prisma as PrismaNS } from "../generated/prisma/client.ts";
import { assertMediaReferences } from "./media.service.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { consumeSubmissionOtp, validateSubmissionOtp } from "./event-submission-otp.service.ts";
import type { CreateEventBody, UpdateEventBody } from "../validators/event.validator.ts";
import { registrationQuestions } from "./event-registration.ts";
import { activeAdminUids, createNotification } from "./notification.service.ts";
import { alertAdmins, clip } from "./admin-alert.service.ts";
import { publicBookingClosures, readBookingOverrides } from "./booking-overrides.service.ts";
import { hasWrittenText, sanitizeRichText } from "../utils/html.ts";
import { uniqueEventSlug } from "./event-slug.service.ts";
const publicInclude = {
  tiers: { orderBy: { sortOrder: "asc" } },
  dates: { orderBy: { date: "asc" } },
  coupons: true,
  organizer: true,
} as const;
const ownerInclude = { ...publicInclude, privateDetails: true } as const;
const registrationInclude = {
  ...publicInclude,
  privateDetails: {
    select: {
      attendeeQuestions: true,
      ticketSaleWindows: true,
      bookingSlotCapacities: true,
      organizerSocialLinks: true,
    },
  },
} as const;
function publicRegistration<
  T extends {
    privateDetails?: {
      attendeeQuestions: unknown;
      ticketSaleWindows: unknown;
      bookingSlotCapacities: unknown;
      organizerSocialLinks?: unknown;
    } | null;
  },
>(event: T) {
  const { privateDetails, coupons, organizer, ...row } = event as T & {
    coupons?: unknown[];
    organizer?: Record<string, unknown> | null;
  };
  return {
    ...row,
    // Payout details and the owning account never leave the server on public reads.
    organizer: organizer ? publicOrganizer(organizer) : organizer,
    // Coupon codes are secret: buyers look one up by code (see findEventCoupon).
    hasCoupons: Array.isArray(coupons) && coupons.length > 0,
    attendeeQuestions: registrationQuestions(privateDetails?.attendeeQuestions),
    ticketSaleWindows: privateDetails?.ticketSaleWindows ?? [],
    bookingSlotCapacities: privateDetails?.bookingSlotCapacities ?? {},
    organizerSocialLinks: publicOrganizerLinks(privateDetails?.organizerSocialLinks),
  };
}
/**
 * Organizer contact details (email, phone, WhatsApp) are for admins only. They stay out of
 * public reads; the owning organizer and admins read the event through ownerInclude instead.
 */
const privateOrganizerLinkKeys = new Set([
  "eventOrganizerEmail",
  "eventOrganizerPhone",
  "whatsapp",
]);
function publicOrganizerLinks(links: unknown) {
  if (!links || typeof links !== "object" || Array.isArray(links)) return {};
  return Object.fromEntries(
    Object.entries(links as Record<string, unknown>).filter(
      ([key]) => !privateOrganizerLinkKeys.has(key),
    ),
  );
}
function publicOrganizer(organizer: Record<string, unknown>) {
  const {
    bankName: _bank,
    accountNumber: _account,
    accountHolder: _holder,
    userId: _user,
    contactEmail: _email,
    contactPhone: _phone,
    ...visible
  } = organizer;
  return visible;
}
const publicStates = ["published", "sold_out", "completed"] as const;
/** Events that are on sale; an organizer's content change sends them back to review. */
const liveStates = ["published", "sold_out"] as const;
/**
 * Fields an organizer may change on a live event without another admin review:
 * discount coupons and the organizer's public profile. Anything buyers rely on
 * (title, description, images, dates, venue, tickets, settings, payout account)
 * must be resubmitted for review.
 */
const operationalFields = new Set([
  "coupons",
  "organizer",
  "privateDetails",
  "termsAccepted",
  "submissionOtp",
]);
function isOperationalPatch(patch: UpdateEventBody) {
  return (
    patch.status === undefined &&
    Object.entries(patch).every(([key, value]) => value === undefined || operationalFields.has(key))
  );
}
const DESCRIPTION_REQUIRED =
  "Write a description of the event before submitting it. Pictures alone are not enough.";
const isLive = (status?: string | null) =>
  !!status && (liveStates as readonly string[]).includes(status);
/** An event by its id or by its readable address name. */
export const refWhere = (ref: string) =>
  /^[0-9a-f-]{36}$/i.test(ref) ? { id: ref } : { slug: ref };
function columns(body: Partial<CreateEventBody>) {
  const {
    organizer: _o,
    privateDetails: _p,
    tiers: _t,
    dates: _d,
    coupons: _c,
    legacyId: _l,
    slug: _slug,
    termsAccepted: _terms,
    submissionOtp: _otp,
    startDate,
    endDate,
    description,
    ...rest
  } = body;
  return {
    ...rest,
    // Descriptions are rendered as HTML on the event page and in admin review.
    ...(description !== undefined ? { description: sanitizeRichText(description) } : {}),
    ...(startDate !== undefined ? { startDate: startDate ? new Date(startDate) : null } : {}),
    ...(endDate !== undefined ? { endDate: endDate ? new Date(endDate) : null } : {}),
    // A JSON column is cleared with DbNull, not a plain null.
    ...(rest.buyerFields === null ? { buyerFields: PrismaNS.DbNull } : {}),
  };
}
/**
 * Edit the ticket tiers of an event that already has orders. Tiers are matched by position;
 * names, descriptions, quantities and limits may change and new tiers may be added, but a
 * sold tier keeps its price, is not removed, and cannot drop below what it has sold.
 */
async function updateSoldTiers(
  tx: Prisma.TransactionClient,
  eventId: string,
  tiers: NonNullable<UpdateEventBody["tiers"]>,
) {
  const existing = await tx.ticketTier.findMany({
    where: { eventId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  if (tiers.length < existing.length)
    throw new HttpError(409, "Ticket types cannot be removed after orders exist");
  for (const [i, current] of existing.entries()) {
    const next = tiers[i];
    if (next.priceKip !== current.priceKip)
      throw new HttpError(409, `The price of "${current.name}" cannot change after orders exist`);
    if (next.quantityTotal != null && next.quantityTotal < current.quantitySold)
      throw new HttpError(
        409,
        `"${current.name}" has already sold ${current.quantitySold}; its quantity cannot be lower`,
      );
    await tx.ticketTier.update({
      where: { id: current.id },
      data: {
        name: next.name,
        description: next.description ?? null,
        quantityTotal: next.quantityTotal ?? null,
        perOrderLimit: next.perOrderLimit ?? null,
        sortOrder: next.sortOrder,
      },
    });
  }
  const added = tiers.slice(existing.length);
  if (added.length) await tx.ticketTier.createMany({ data: added.map((t) => ({ ...t, eventId })) });
}
async function children(
  tx: Prisma.TransactionClient,
  eventId: string,
  body: Partial<CreateEventBody>,
) {
  if (body.tiers?.length)
    await tx.ticketTier.createMany({ data: body.tiers.map((t) => ({ ...t, eventId })) });
  if (body.dates?.length)
    await tx.eventDate.createMany({
      data: body.dates.map((d) => ({ ...d, date: new Date(d.date), eventId })),
    });
  if (body.coupons?.length)
    await tx.coupon.createMany({ data: body.coupons.map((c) => ({ ...c, eventId })) });
}
async function savePrivateDetails(
  tx: Prisma.TransactionClient,
  eventId: string,
  details: CreateEventBody["privateDetails"],
) {
  if (!details) return;
  const data = {
    ...details,
    bookingSlotCapacities: details.bookingSlotCapacities ?? undefined,
    attendeeQuestions: details.attendeeQuestions as Prisma.InputJsonValue | undefined,
    ticketSaleWindows: details.ticketSaleWindows as Prisma.InputJsonValue | undefined,
    organizerSocialLinks: details.organizerSocialLinks ?? undefined,
  };
  await tx.eventPrivateDetails.upsert({
    where: { eventId },
    create: { ...data, eventId },
    update: data,
  });
}
export async function createEvent(body: CreateEventBody, uid: string) {
  if (body.rejectionReason)
    throw new HttpError(400, "Review reasons cannot be set when creating events");
  assertMediaReferences(
    [
      body.coverImageUrl,
      body.galleryUrls,
      body.zoneImageUrl,
      body.organizer?.logoUrl,
      body.privateDetails?.organizerSocialLinks?.eventOrganizerLogo,
    ],
    uid,
    "public",
  );
  const role = await db.user.findUnique({
    where: { authId: uid },
    select: { role: true, organizerTermsAcceptedAt: true },
  });
  const submitting = role?.role === "organizer" && body.status === "pending_review";
  if (role?.role === "organizer" && !role.organizerTermsAcceptedAt && !body.termsAccepted)
    throw new HttpError(400, "Accept the organizer terms before creating an event");
  const otp = submitting ? await validateSubmissionOtp(uid, body.submissionOtp) : null;
  if (body.status === "pending_review" && !hasWrittenText(body.description))
    throw new HttpError(400, DESCRIPTION_REQUIRED);
  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { authId: uid }, include: { organizer: true } });
    if (!user) throw new HttpError(403, "A registered account is required");
    if (user.role !== "admin" && (user.role !== "organizer" || !user.organizer))
      throw new HttpError(403, "An approved organizer profile is required");
    if (user.role === "organizer" && body.termsAccepted && !user.organizerTermsAcceptedAt)
      await tx.user.updateMany({
        where: { id: user.id, organizerTermsAcceptedAt: null },
        data: { organizerTermsAcceptedAt: new Date() },
      });
    if (!["draft", "pending_review"].includes(body.status ?? "draft"))
      throw new HttpError(403, "Submit the event for admin review before publication");
    // An event always has an organizer for ownership and accounting. Admins do not
    // need to apply for that role; provision their owner record without changing role.
    const organizer =
      user.organizer ??
      (await tx.organizer.upsert({
        where: { userId: user.id },
        create: { userId: user.id, name: "Pasopkan Admin" },
        update: {},
      }));
    const event = await tx.event.create({
      data: {
        ...columns(body),
        title: body.title,
        slug: await uniqueEventSlug(tx, body.title),
        organizerId: organizer.id,
      },
    });
    await children(tx, event.id, body);
    await savePrivateDetails(tx, event.id, body.privateDetails);
    if (otp) await consumeSubmissionOtp(tx, otp);
    if (body.termsAccepted) {
      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: "event.terms_accepted",
          entityType: "Event",
          entityId: event.id,
          metadata: { at: new Date().toISOString() },
        },
      });
    }
    if (body.organizer)
      await tx.organizer.update({ where: { id: organizer.id }, data: body.organizer });
    if (submitting) await notifyAdminsOfSubmission(tx, event);
    return tx.event.findUnique({ where: { id: event.id }, include: ownerInclude });
  });
  if (submitting && created) void alertAdmins(`New event to review: "${clip(created.title)}".`);
  return created;
}
export async function updateEvent(ref: string, patch: UpdateEventBody, uid: string) {
  // An admin editing an organizer's event re-sends the organizer's own uploads; images
  // already on this event may stay, while any new image must be the editor's upload.
  const stored = await db.event.findFirst({
    where: refWhere(ref),
    select: {
      coverImageUrl: true,
      galleryUrls: true,
      zoneImageUrl: true,
      organizer: { select: { logoUrl: true } },
      privateDetails: { select: { organizerSocialLinks: true } },
    },
  });
  const kept = new Set(JSON.stringify(stored ?? {}).match(/storage:\/\/[^"\\]+/g) ?? []);
  assertMediaReferences(
    [
      patch.coverImageUrl,
      patch.galleryUrls,
      patch.zoneImageUrl,
      patch.organizer?.logoUrl,
      patch.privateDetails?.organizerSocialLinks?.eventOrganizerLogo,
    ],
    uid,
    "public",
    kept,
  );
  const [actorRole, currentEvent] = await Promise.all([
    db.user.findUnique({
      where: { authId: uid },
      select: { role: true, organizerTermsAcceptedAt: true },
    }),
    db.event.findFirst({ where: refWhere(ref), select: { status: true } }),
  ]);
  // Every organizer submission (first or repeated) and every content change to a
  // live event needs a fresh one-use SMS code; the transaction re-checks this.
  const submitting =
    actorRole?.role === "organizer" &&
    (patch.status === "pending_review" ||
      (isLive(currentEvent?.status) && !isOperationalPatch(patch)));
  if (
    actorRole?.role === "organizer" &&
    isLive(currentEvent?.status) &&
    patch.status !== undefined &&
    patch.status !== "pending_review"
  )
    throw new HttpError(
      409,
      "A live event can only be resubmitted for review; ask an admin to cancel it",
    );
  if (submitting && !actorRole?.organizerTermsAcceptedAt && !patch.termsAccepted)
    throw new HttpError(400, "Accept the organizer terms before submitting an event");
  const otp = submitting ? await validateSubmissionOtp(uid, patch.submissionOtp) : null;
  let submittedTitle: string | null = null;
  const updated = await db.$transaction(async (tx) => {
    const event = await tx.event.findFirst({ where: refWhere(ref), include: { organizer: true } });
    if (!event) return null;
    const [locked] = await tx.$queryRaw<
      Array<{ status: string }>
    >`SELECT status FROM "Event" WHERE id = ${event.id}::uuid FOR UPDATE`;
    if (!locked) return null;
    event.status = locked.status as typeof event.status;
    const actor = await tx.user.findUnique({ where: { authId: uid } });
    if (
      !actor ||
      (actor.role !== "admin" &&
        (actor.role !== "organizer" || event.organizer.userId !== actor.id))
    )
      throw new HttpError(403, "You do not have permission to modify this event");
    if (actor.role === "organizer" && patch.termsAccepted && !actor.organizerTermsAcceptedAt)
      await tx.user.updateMany({
        where: { id: actor.id, organizerTermsAcceptedAt: null },
        data: { organizerTermsAcceptedAt: new Date() },
      });
    const organizerLiveEdit =
      actor.role !== "admin" && isLive(event.status) && !isOperationalPatch(patch);
    if (actor.role === "organizer" && patch.status === "pending_review" && !otp)
      throw new HttpError(403, "Event submission requires a fresh phone OTP");
    if (["cancelled", "completed"].includes(event.status))
      throw new HttpError(409, "Closed events cannot be modified or reopened");
    // Admins may still correct older events that were published without a description.
    if (submitting && !hasWrittenText(patch.description ?? event.description))
      throw new HttpError(400, DESCRIPTION_REQUIRED);
    if (organizerLiveEdit) {
      if (patch.status !== undefined && patch.status !== "pending_review")
        throw new HttpError(
          409,
          "A live event can only be resubmitted for review; ask an admin to cancel it",
        );
      if (!otp)
        throw new HttpError(
          403,
          "Changes to a live event need a fresh phone OTP and another admin review",
        );
    }
    if (
      patch.status &&
      !["draft", "pending_review"].includes(patch.status) &&
      actor.role !== "admin"
    )
      throw new HttpError(403, "Admin review is required");
    if (patch.status === "published" && event.status !== "pending_review")
      throw new HttpError(409, "Event must be submitted for review");
    if (
      patch.status === "rejected" &&
      (event.status !== "pending_review" || !patch.rejectionReason?.trim())
    )
      throw new HttpError(400, "Reject a submitted event with a reason");
    if (patch.rejectionReason && actor.role !== "admin")
      throw new HttpError(403, "Only admins may set review reasons");
    if (patch.status === "cancelled")
      throw new HttpError(409, "Use the audited cancellation workflow");
    // Once tickets are sold, orders point at their tiers: edit those tiers in place
    // instead of replacing them.
    const tiersInPlace =
      patch.tiers !== undefined && (await tx.order.count({ where: { eventId: event.id } })) > 0;
    if (tiersInPlace) await updateSoldTiers(tx, event.id, patch.tiers!);
    const data = columns(patch);
    if (patch.status === "published" || patch.status === "pending_review")
      Object.assign(data, { rejectionReason: null });
    if (organizerLiveEdit) data.status = "pending_review";
    // The web address follows the title until the event first goes on sale; after that
    // it stays put so shared links keep working.
    const neverLive = ["draft", "pending_review", "rejected"].includes(event.status);
    if (!event.slug || (neverLive && patch.title !== undefined && patch.title !== event.title))
      Object.assign(data, {
        slug: await uniqueEventSlug(tx, patch.title ?? event.title, event.id),
      });
    // Operational edits to a live event may only touch the organizer's public
    // links; payout account and buyer-facing details stay as reviewed.
    const operationalLiveEdit =
      actor.role !== "admin" && isLive(event.status) && !organizerLiveEdit;
    const privateDetails =
      operationalLiveEdit && patch.privateDetails
        ? { organizerSocialLinks: patch.privateDetails.organizerSocialLinks }
        : patch.privateDetails;
    await tx.event.update({ where: { id: event.id }, data });
    if (patch.tiers !== undefined && !tiersInPlace)
      await tx.ticketTier.deleteMany({ where: { eventId: event.id } });
    if (patch.dates !== undefined) await tx.eventDate.deleteMany({ where: { eventId: event.id } });
    if (patch.coupons !== undefined) await tx.coupon.deleteMany({ where: { eventId: event.id } });
    await children(tx, event.id, tiersInPlace ? { ...patch, tiers: undefined } : patch);
    await savePrivateDetails(tx, event.id, privateDetails);
    if (operationalLiveEdit)
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "event.live_update",
          entityType: "Event",
          entityId: event.id,
          metadata: {
            fields: Object.keys(patch).filter(
              (key) => patch[key as keyof UpdateEventBody] !== undefined,
            ),
          },
        },
      });
    if (otp) {
      await consumeSubmissionOtp(tx, otp);
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "event.terms_accepted",
          entityType: "Event",
          entityId: event.id,
          metadata: { at: new Date().toISOString() },
        },
      });
    }
    if (patch.organizer)
      await tx.organizer.update({ where: { id: event.organizerId }, data: patch.organizer });
    if (data.status && data.status !== event.status) {
      if (actor.role === "admin" && ["published", "rejected"].includes(patch.status))
        await tx.event.update({
          where: { id: event.id },
          data: { reviewedByUserId: actor.id, reviewedAt: new Date() },
        });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "event.status",
          entityType: "Event",
          entityId: event.id,
          metadata: { before: event.status, after: data.status },
        },
      });

      if (actor.role === "admin" && ["published", "rejected"].includes(data.status)) {
        const organizerUser = await tx.user.findUnique({
          where: { id: event.organizer.userId },
          select: { authId: true },
        });
        if (organizerUser?.authId) {
          const approved = data.status === "published";
          await createNotification(
            organizerUser.authId,
            {
              type: approved ? "verified" : "system",
              topic: "eventStatus",
              title: approved ? "Event approved" : "Event needs changes",
              titleLo: approved ? "ກິດຈະກຳຜ່ານການອະນຸມັດ" : "ກິດຈະກຳຕ້ອງປັບປຸງ",
              message: approved
                ? `Your event “${event.title}” is now published.`
                : `Your event “${event.title}” was rejected. Reason: ${patch.rejectionReason ?? "Please review and update your event."}`,
              messageLo: approved
                ? `ກິດຈະກຳ “${event.title}” ຂອງທ່ານໄດ້ຮັບອະນຸມັດແລະເຜີຍແຜ່ແລ້ວ.`
                : `ກິດຈະກຳ “${event.title}” ຖືກປະຕິເສດ: ${patch.rejectionReason ?? "ກະລຸນາກວດສອບແລະແກ້ໄຂ."}`,
              data: {
                eventId: event.id,
                status: approved ? "approved" : "rejected",
                ...(!approved && patch.rejectionReason
                  ? { rejectionReason: patch.rejectionReason }
                  : {}),
              },
            },
            tx,
          );
        }
      } else if (actor.role === "organizer" && data.status === "pending_review") {
        await notifyAdminsOfSubmission(tx, event);
        submittedTitle = event.title;
      }
    }
    return tx.event.findUnique({ where: { id: event.id }, include: ownerInclude });
  });
  if (submittedTitle) void alertAdmins(`Event to review: "${clip(submittedTitle)}".`);
  return updated;
}

/** In-app notice to every active admin that an organizer submitted an event for review. */
async function notifyAdminsOfSubmission(
  tx: Prisma.TransactionClient,
  event: { id: string; title: string },
) {
  const adminUids = await activeAdminUids(tx);
  await Promise.all(
    adminUids.map((adminUid) =>
      createNotification(
        adminUid,
        {
          type: "noted",
          title: "Event submitted for review",
          titleLo: "ມີກິດຈະກຳລໍຖ້າກວດສອບ",
          message: `Organizer submitted “${event.title}” for review.`,
          messageLo: `Organizer ໄດ້ສົ່ງ “${event.title}” ເພື່ອກວດສອບ.`,
          data: { eventId: event.id, status: "pending_review" },
        },
        tx,
      ),
    ),
  );
}
export async function listEvents(query: {
  status?: string;
  mine?: boolean;
  viewerUid?: string;
  cursor?: string;
  limit: number;
}) {
  if (query.mine && !query.viewerUid) throw new HttpError(401, "Sign in to list your events");
  if (query.mine) {
    const viewer = await db.user.findUnique({
      where: { authId: query.viewerUid! },
      select: { role: true },
    });
    if (viewer?.role !== "organizer" && viewer?.role !== "admin")
      return { events: [], nextCursor: null };
  }
  const where: Prisma.EventWhereInput = query.mine
    ? { organizer: { user: { authId: query.viewerUid } } }
    : {
        status: { in: [...publicStates] },
        eventPrivacy: "public",
        // A suspended or deleted organizer's events stop being listed and sold.
        organizer: { user: { isSuspended: false, deletedAt: null } },
      };
  const rows = await db.event.findMany({
    where: { AND: [where, ...(query.status ? [{ status: query.status as any }] : [])] },
    include: query.mine ? ownerInclude : registrationInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const events = rows
    .slice(0, query.limit)
    .map((row) => (query.mine ? row : publicRegistration(row)));
  return { events, nextCursor: rows.length > query.limit ? (events.at(-1)?.id ?? null) : null };
}
/** The event for this viewer, with closed booking days and paused slots for booking events. */
export async function getEvent(ref: string, uid?: string) {
  const event = await findEventForViewer(ref, uid);
  if (!event || event.dateType !== "booking") return event;
  return {
    ...event,
    bookingClosures: publicBookingClosures(await readBookingOverrides(db, event.id)),
  };
}

async function findEventForViewer(ref: string, uid?: string) {
  const event = await db.event.findFirst({ where: refWhere(ref), include: registrationInclude });
  if (!event) return null;
  const actor = uid ? await db.user.findUnique({ where: { authId: uid } }) : null;
  const ownsEvent =
    !!actor &&
    (actor.role === "admin" || (actor.role === "organizer" && event.organizer.userId === actor.id));
  if (ownsEvent) return db.event.findUnique({ where: { id: event.id }, include: ownerInclude });
  if (actor) {
    const staffAssignment = await db.eventStaff.findUnique({
      where: { eventId_userId: { eventId: event.id, userId: actor.id } },
      select: { revokedAt: true },
    });
    if (staffAssignment && !staffAssignment.revokedAt) {
      return publicRegistration(event);
    }
  }
  if (
    event.eventPrivacy !== "public" ||
    !(publicStates as readonly string[]).includes(event.status)
  )
    return null;
  const host = await db.user.findUnique({
    where: { id: event.organizer.userId },
    select: { isSuspended: true, deletedAt: true },
  });
  if (!host || host.isSuspended || host.deletedAt) return null;
  return publicRegistration(event);
}

/**
 * Look up one active coupon of a public event by its exact code. The server
 * still validates limits and dates again when the order is placed.
 */
export async function findEventCoupon(ref: string, code: string) {
  const event = await db.event.findFirst({
    where: {
      ...refWhere(ref),
      status: { in: [...liveStates] },
      organizer: { user: { isSuspended: false, deletedAt: null } },
    },
    select: { id: true },
  });
  if (!event) return null;
  const now = new Date();
  return db.coupon.findFirst({
    where: {
      eventId: event.id,
      code: { equals: code.trim(), mode: "insensitive" },
      isActive: true,
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
      ],
    },
    select: {
      id: true,
      code: true,
      discountType: true,
      discountValue: true,
      maxDiscountAmount: true,
      isActive: true,
      startsAt: true,
      expiresAt: true,
    },
  });
}
