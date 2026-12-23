import { unpaidNetSales } from "./payout.service.ts";
import { db } from "../config/database.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { getOrCreateUser } from "./user.service.ts";
import { requireVerifiedPhone } from "./verified-phone.service.ts";
import { activeAdminUids, createNotification } from "./notification.service.ts";
import { alertAdmins, clip } from "./admin-alert.service.ts";

export async function applyAsOrganizer(uid: string, name: string, description?: string) {
  const phone = await requireVerifiedPhone(uid);
  const user = await getOrCreateUser(uid);
  const application = await db.$transaction(async (tx) => {
    // Serialize submissions for one account so rapid retries cannot create two pending requests.
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    if (await tx.organizer.findUnique({ where: { userId: user.id } }))
      throw new HttpError(409, "Already an organizer");
    if (await tx.organizerApplication.count({ where: { userId: user.id, status: "pending" } }))
      throw new HttpError(409, "Organizer application is already pending");
    await tx.user.update({ where: { id: user.id }, data: { phone } });
    const application = await tx.organizerApplication.create({
      data: { userId: user.id, name, description },
    });
    for (const adminUid of await activeAdminUids(tx)) {
      await createNotification(
        adminUid,
        {
          type: "noted",
          title: "Organizer application awaiting review",
          titleLo: "ມີຄຳຂໍ Organizer ລໍຖ້າກວດສອບ",
          message: `${name} applied to become an Organizer.`,
          messageLo: `${name} ໄດ້ສົ່ງຄຳຂໍເປັນ Organizer.`,
          data: { applicationId: application.id, status: "pending" },
        },
        tx,
      );
    }
    return application;
  });
  void alertAdmins(`New organizer application from "${clip(name)}".`);
  return application;
}

/** Self-service organizer setup lets a signed-in user save drafts immediately. */
export async function activateOrganizer(uid: string) {
  const user = await getOrCreateUser(uid);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const current = await tx.user.findUnique({
      where: { id: user.id },
      include: { organizer: true },
    });
    if (!current) throw new HttpError(403, "A registered account is required");
    if (current.role === "admin") return { role: current.role, organizer: current.organizer };
    const name =
      [current.firstName, current.lastName].filter(Boolean).join(" ").trim() || "Organizer";
    const organizer = await tx.organizer.upsert({
      where: { userId: current.id },
      create: { userId: current.id, name },
      update: {},
    });
    if (current.role !== "organizer") {
      await tx.user.update({ where: { id: current.id }, data: { role: "organizer" } });
      await tx.auditLog.create({
        data: {
          actorId: current.id,
          action: "organizer.self_activated",
          entityType: "User",
          entityId: current.id,
        },
      });
    }
    return { role: "organizer", organizer };
  });
}

export async function reviewOrganizer(uid: string, id: string, approve: boolean, reason?: string) {
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUnique({ where: { authId: uid } });
    if (admin?.role !== "admin") throw new HttpError(403, "Admins only");
    await tx.$queryRaw`SELECT id FROM "OrganizerApplication" WHERE id = ${id}::uuid FOR UPDATE`;
    const application = await tx.organizerApplication.findUnique({ where: { id } });
    if (!application) throw new HttpError(404, "Application not found");
    if (application.status !== "pending") throw new HttpError(409, "Application already reviewed");
    if (!approve && !reason?.trim()) throw new HttpError(400, "Rejection reason is required");
    const row = await tx.organizerApplication.update({
      where: { id },
      data: {
        status: approve ? "approved" : "rejected",
        reviewedByUserId: admin.id,
        reviewedAt: new Date(),
        rejectionReason: approve ? null : reason,
      },
    });
    if (approve) {
      await tx.organizer.upsert({
        where: { userId: application.userId },
        create: {
          userId: application.userId,
          name: application.name,
          description: application.description,
        },
        update: { name: application.name, description: application.description },
      });
      await tx.user.updateMany({
        where: { id: application.userId, role: "user" },
        data: { role: "organizer" },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: approve ? "organizer.approved" : "organizer.rejected",
        entityType: "OrganizerApplication",
        entityId: id,
      },
    });
    const applicant = await tx.user.findUnique({
      where: { id: application.userId },
      select: { authId: true },
    });
    if (applicant) {
      await createNotification(
        applicant.authId,
        {
          type: approve ? "verified" : "system",
          title: approve ? "Organizer application approved" : "Organizer application rejected",
          titleLo: approve ? "ຄຳຂໍ Organizer ໄດ້ຮັບອະນຸມັດ" : "ຄຳຂໍ Organizer ຖືກປະຕິເສດ",
          message: approve
            ? "You can now create an Event."
            : `Your Organizer application was rejected: ${reason?.trim()}`,
          messageLo: approve
            ? "ທ່ານສາມາດສ້າງກິດຈະກຳໄດ້ແລ້ວ."
            : `ຄຳຂໍ Organizer ຖືກປະຕິເສດ: ${reason?.trim()}`,
          data: {
            applicationId: application.id,
            status: approve ? "approved" : "rejected",
            ...(!approve && reason?.trim() ? { rejectionReason: reason.trim() } : {}),
          },
        },
        tx,
      );
    }
    return row;
  });
}

export async function cancelEvent(uid: string, id: string) {
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUnique({ where: { authId: uid } });
    if (admin?.role !== "admin") throw new HttpError(403, "Admins only");
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${id}::uuid FOR UPDATE`;
    const event = await tx.event.findUnique({ where: { id } });
    if (!event) throw new HttpError(404, "Event not found");
    if (event.status === "cancelled") return event;
    const payments = await tx.payment.findMany({
      where: { order: { eventId: id }, state: "completed" },
    });
    for (const payment of payments) {
      // Lock the payment so concurrent refund approval cannot exceed the amount.
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id}::uuid FOR UPDATE`;
      const reserved = await tx.refund.aggregate({
        where: { paymentId: payment.id, status: { notIn: ["rejected", "failed"] } },
        _sum: { amountKip: true },
      });
      // PhaJay refunds whole transactions only. If a refund is already active for
      // this payment it covers the whole amount; nothing more to create.
      if ((reserved._sum.amountKip ?? 0) === 0)
        await tx.refund.create({
          data: { paymentId: payment.id, amountKip: payment.amountKip, reason: "Event cancelled" },
        });
    }
    // Everyone holding a confirmed order, before tickets are voided below.
    const buyers = await tx.order.findMany({
      where: { eventId: id, status: "confirmed" },
      select: { userId: true, totalKip: true },
    });
    await tx.orderItem.updateMany({
      where: { order: { eventId: id }, status: { in: ["pending", "valid"] } },
      data: { status: "void" },
    });
    await tx.order.updateMany({
      where: { eventId: id, status: "pending" },
      data: { expiresAt: new Date() },
    });
    const result = await tx.event.update({ where: { id }, data: { status: "cancelled" } });
    const paidBuyers = new Set(buyers.filter((b) => b.totalKip > 0).map((b) => b.userId));
    const data = { eventId: id, status: "cancelled" };
    await tx.notification.createMany({
      data: [...new Set(buyers.map((b) => b.userId))].map((userId) => ({
        userId,
        type: "ticket",
        title: "Event cancelled",
        titleLo: "ກິດຈະກຳຖືກຍົກເລີກ",
        message: paidBuyers.has(userId)
          ? `"${event.title}" has been cancelled. Your ticket is no longer valid and a full refund has been requested for you. Pasopkan will send it to your bank account after review.`
          : `"${event.title}" has been cancelled. Your ticket is no longer valid.`,
        messageLo: paidBuyers.has(userId)
          ? `"${event.title}" ຖືກຍົກເລີກແລ້ວ. ປີ້ຂອງທ່ານໃຊ້ບໍ່ໄດ້ອີກ ແລະ ລະບົບໄດ້ສ້າງຄຳຂໍຄືນເງິນເຕັມຈຳນວນໃຫ້ທ່ານແລ້ວ. Pasopkan ຈະໂອນເງິນຄືນເຂົ້າບັນຊີທະນາຄານຂອງທ່ານຫຼັງຈາກກວດສອບ.`
          : `"${event.title}" ຖືກຍົກເລີກແລ້ວ. ປີ້ຂອງທ່ານໃຊ້ບໍ່ໄດ້ອີກ.`,
        data,
      })),
    });
    const owner = await tx.organizer.findUnique({
      where: { id: event.organizerId },
      select: { userId: true },
    });
    if (owner)
      await tx.notification.create({
        data: {
          userId: owner.userId,
          type: "system",
          title: "Your event was cancelled",
          titleLo: "ກິດຈະກຳຂອງທ່ານຖືກຍົກເລີກ",
          message: `Pasopkan cancelled "${event.title}". Buyers have been notified and paid orders will be refunded in full.`,
          messageLo: `Pasopkan ໄດ້ຍົກເລີກ "${event.title}". ຜູ້ຊື້ໄດ້ຮັບແຈ້ງແລ້ວ ແລະ ຄຳສັ່ງຊື້ທີ່ຈ່າຍແລ້ວຈະຖືກຄືນເງິນເຕັມຈຳນວນ.`,
          data,
        },
      });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "event.cancelled",
        entityType: "Event",
        entityId: id,
        metadata: { notifiedBuyers: new Set(buyers.map((b) => b.userId)).size },
      },
    });
    return result;
  });
}

export async function approveRefund(uid: string, id: string) {
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUnique({ where: { authId: uid } });
    if (admin?.role !== "admin") throw new HttpError(403, "Admins only");
    const initial = await tx.refund.findUnique({
      where: { id },
      select: { paymentId: true, payment: { select: { order: { select: { eventId: true } } } } },
    });
    if (!initial) throw new HttpError(404, "Refund not found");
    // Lock order matches cancelEvent and payouts: Event first, then Payment.
    await tx.$queryRaw`SELECT id FROM "Event" WHERE id = ${initial.payment.order.eventId}::uuid FOR UPDATE`;
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${initial.paymentId}::uuid FOR UPDATE`;
    // Check-in locks the ticket too, so nobody is let in while their refund is being approved.
    await tx.$queryRaw`SELECT i.id FROM "OrderItem" i JOIN "Payment" p ON p."orderId" = i."orderId" WHERE p.id = ${initial.paymentId}::uuid ORDER BY i.id FOR UPDATE OF i`;
    const refund = await tx.refund.findUniqueOrThrow({
      where: { id },
      include: {
        payment: {
          include: {
            order: {
              include: { user: true, items: true, event: true },
            },
          },
        },
      },
    });
    if (refund.status !== "pending_approval") throw new HttpError(409, "Refund already reviewed");
    if (refund.payment.state !== "completed") throw new HttpError(409, "Payment is not settled");
    // The refund comes out of sales the organizer has not been paid for yet, and so lowers the
    // next payout. A late payment (order not confirmed) was never part of their sales.
    if (
      refund.payment.order.status === "confirmed" &&
      (await unpaidNetSales(refund.payment.order.eventId, tx)) < refund.payment.amountKip &&
      (await tx.eventPayout.count({
        where: { eventId: refund.payment.order.eventId, status: "paid" },
      })) > 0
    )
      throw new HttpError(
        409,
        "The organizer has already been paid out for this event, and its unpaid sales do not cover this refund. Recover the amount from the organizer before approving this refund.",
      );
    // Asking for a refund stops the ticket, but one may have been used before that rule. An admin
    // who wants to refund a used ticket anyway creates that refund themselves.
    if (
      refund.payment.order.event.status !== "cancelled" &&
      refund.payment.order.items.some((item) => item.status === "checked_in")
    ) {
      const askedByBuyer = await tx.auditLog.count({
        where: { action: "refund.requested", entityType: "Refund", entityId: id },
      });
      if (askedByBuyer > 0)
        throw new HttpError(
          409,
          "This ticket was already used at the event. Reject this request; to refund it anyway, create a refund yourself.",
        );
    }
    const reserved = await tx.refund.aggregate({
      where: {
        paymentId: refund.paymentId,
        id: { not: id },
        status: { in: ["approved", "processing", "succeeded"] },
      },
      _sum: { amountKip: true },
    });
    // PhaJay refunds whole transactions only, so a refund must cover the full
    // payment and be the only one. (Older partial requests are refused here.)
    if (refund.amountKip !== refund.payment.amountKip)
      throw new HttpError(
        409,
        "PhaJay only refunds the full payment. Reject this request and create a full refund instead.",
      );
    if ((reserved._sum.amountKip ?? 0) > 0)
      throw new HttpError(409, "This payment already has an approved refund");
    const result = await tx.refund.update({
      where: { id },
      data: { status: "approved", reviewedAt: new Date(), reviewedByUserId: admin.id },
    });
    if (refund.payment.order.status === "confirmed") {
      const activeItems = refund.payment.order.items.filter(
        (item) => item.status === "valid" || item.status === "pending",
      );
      const quantities = new Map<string, number>();
      for (const item of activeItems) {
        quantities.set(item.tierId, (quantities.get(item.tierId) ?? 0) + 1);
      }
      for (const [tierId, quantity] of quantities) {
        await tx.ticketTier.update({
          where: { id: tierId },
          data: { quantitySold: { decrement: quantity } },
        });
      }
      await tx.order.update({
        where: { id: refund.payment.orderId },
        data: { status: "refunded" },
      });
      await tx.orderItem.updateMany({
        where: { orderId: refund.payment.orderId },
        data: { status: "refunded" },
      });
    }
    await createNotification(
      refund.payment.order.user.authId,
      {
        type: "ticket",
        topic: "refunds",
        title: "Refund approved",
        titleLo: "ຄຳຮ້ອງຂໍຄືນເງິນໄດ້ຮັບອະນຸມັດ",
        message: `Your refund for ${refund.payment.order.eventTitle} (${refund.payment.order.orderNumber}) has been approved.`,
        messageLo: `ການຄືນເງິນສຳລັບ ${refund.payment.order.eventTitle} (${refund.payment.order.orderNumber}) ໄດ້ຮັບການອະນຸມັດແລ້ວ.`,
        data: { orderId: refund.payment.orderId, refundId: refund.id },
      },
      tx,
    );
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "refund.approved",
        entityType: "Refund",
        entityId: id,
        metadata: { amountKip: refund.amountKip },
      },
    });
    return result;
  });
}

export async function rejectRefund(uid: string, id: string) {
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUnique({ where: { authId: uid } });
    if (admin?.role !== "admin") throw new HttpError(403, "Admins only");
    const refund = await tx.refund.findUnique({
      where: { id },
      include: {
        payment: {
          include: {
            order: {
              include: { user: { select: { authId: true } }, event: { select: { status: true } } },
            },
          },
        },
      },
    });
    if (!refund) throw new HttpError(404, "Refund not found");
    if (refund.status !== "pending_approval") throw new HttpError(409, "Refund already reviewed");
    const result = await tx.refund.update({
      where: { id },
      data: { status: "rejected", reviewedAt: new Date(), reviewedByUserId: admin.id },
    });
    const { order } = refund.payment;
    // Late payments and cancelled events leave no usable ticket behind.
    const ticketValid = order.status === "confirmed" && order.event.status !== "cancelled";
    await createNotification(
      order.user.authId,
      {
        type: "ticket",
        topic: "refunds",
        title: "Refund request not approved",
        titleLo: "ຄຳຮ້ອງຂໍຄືນເງິນບໍ່ໄດ້ຮັບອະນຸມັດ",
        message: `Your refund request for ${order.eventTitle} (${order.orderNumber}) was not approved.${ticketValid ? " Your ticket is still valid." : ""} Contact Pasopkan if you have questions.`,
        messageLo: `ຄຳຮ້ອງຂໍຄືນເງິນສຳລັບ ${order.eventTitle} (${order.orderNumber}) ບໍ່ໄດ້ຮັບອະນຸມັດ.${ticketValid ? " ປີ້ຂອງທ່ານຍັງໃຊ້ໄດ້." : ""} ຕິດຕໍ່ Pasopkan ຖ້າມີຄຳຖາມ.`,
        data: { orderId: order.id, refundId: id },
      },
      tx,
    );
    await tx.auditLog.create({
      data: { actorId: admin.id, action: "refund.rejected", entityType: "Refund", entityId: id },
    });
    return result;
  });
}

export async function createAdminRefund(uid: string, input: { reference: string; reason: string }) {
  const code = input.reference.trim();
  return db.$transaction(async (tx) => {
    const admin = await tx.user.findUnique({ where: { authId: uid } });
    if (admin?.role !== "admin") throw new HttpError(403, "Admins only");
    const order = await tx.order.findFirst({
      where: {
        OR: [{ orderNumber: code }, { items: { some: { ticketCode: code } } }],
      },
      include: {
        payments: {
          where: { state: "completed" },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!order) throw new HttpError(404, "Order or ticket code not found");
    const payment = order.payments[0];
    if (!payment) throw new HttpError(409, "Order has no settled payment to refund");
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id}::uuid FOR UPDATE`;
    const reserved = await tx.refund.aggregate({
      where: {
        paymentId: payment.id,
        // A failed refund is retried, never replaced: the retry first checks that it really failed.
        status: { not: "rejected" },
      },
      _sum: { amountKip: true },
    });
    if ((reserved._sum.amountKip ?? 0) > 0)
      throw new HttpError(
        409,
        "This payment already has a refund. If it failed, retry that one instead.",
      );
    // PhaJay refunds whole transactions only.
    const amountKip = payment.amountKip;
    const refund = await tx.refund.create({
      data: {
        paymentId: payment.id,
        amountKip,
        currency: payment.currency,
        reason: input.reason.trim(),
        status: "pending_approval",
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: admin.id,
        action: "refund.created",
        entityType: "Refund",
        entityId: refund.id,
        metadata: { orderNumber: order.orderNumber, amountKip },
      },
    });
    return refund;
  });
}
