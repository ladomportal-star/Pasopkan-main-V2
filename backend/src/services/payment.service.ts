import type { IncomingHttpHeaders } from "node:http";
import { db } from "../config/database.ts";
import { env } from "../config/env.ts";
import { HttpError } from "../middlewares/error.middleware.ts";
import { createNotification } from "./notification.service.ts";
import {
  ProviderRefusedError,
  type PaymentCheckoutMethod,
  type PaymentProvider,
} from "./payment-provider.ts";
import { PhajayProvider } from "./phajay-provider.ts";
import { releaseOrderStock } from "./order-reservation.ts";
import { kickWhatsAppOutbox, queueOrderWhatsApp } from "./whatsapp.service.ts";
import { logger } from "../utils/logger.ts";
import type { Prisma } from "../lib/prisma.ts";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Tell the buyer when PhaJay reports that their refund was sent or could not be sent. */
async function notifyRefundOutcome(tx: Prisma.TransactionClient, refundId: string, status: string) {
  if (status !== "succeeded" && status !== "failed") return;
  const refund = await tx.refund.findUnique({
    where: { id: refundId },
    select: {
      amountKip: true,
      payment: {
        select: {
          orderId: true,
          order: {
            select: { orderNumber: true, eventTitle: true, user: { select: { authId: true } } },
          },
        },
      },
    },
  });
  if (!refund) return;
  const { order } = refund.payment;
  const amount = refund.amountKip.toLocaleString("en-US");
  const sent = status === "succeeded";
  await createNotification(
    order.user.authId,
    {
      type: "ticket",
      topic: "refunds",
      title: sent ? "Refund sent" : "Refund delayed",
      titleLo: sent ? "ໂອນເງິນຄືນແລ້ວ" : "ການຄືນເງິນຊັກຊ້າ",
      message: sent
        ? `${amount} LAK for ${order.eventTitle} (${order.orderNumber}) has been sent back to your account.`
        : `We could not send the refund for ${order.eventTitle} (${order.orderNumber}) yet. Pasopkan will follow up with you.`,
      messageLo: sent
        ? `ເງິນ ${amount} ກີບ ສຳລັບ ${order.eventTitle} (${order.orderNumber}) ຖືກໂອນຄືນເຂົ້າບັນຊີຂອງທ່ານແລ້ວ.`
        : `ຍັງບໍ່ສາມາດໂອນເງິນຄືນສຳລັບ ${order.eventTitle} (${order.orderNumber}) ໄດ້. Pasopkan ຈະຕິດຕໍ່ທ່ານ.`,
      data: { orderId: refund.payment.orderId, refundId },
    },
    tx,
  );
}

/** Well past PhaJay's request timeout: after this a refund request can no longer be running. */
const REFUND_REPLY_WAIT_MS = 2 * 60_000;

/** Record what PhaJay reports for a refund. Once the money is back, the payment, order and
 *  tickets are all marked refunded (a completed payment only ever moves to refunded). */
async function applyRefundStatus(
  tx: Prisma.TransactionClient,
  refund: { id: string; status: string; paymentId: string; payment: { orderId: string } },
  status: "succeeded" | "processing" | "failed",
  providerRefundId?: string,
) {
  const updated = await tx.refund.update({
    where: { id: refund.id },
    data: { status, ...(providerRefundId ? { providerRefundId } : {}) },
  });
  if (status !== refund.status) await notifyRefundOutcome(tx, refund.id, status);
  if (status === "succeeded") {
    await tx.payment.updateMany({
      where: { id: refund.paymentId, state: "completed" },
      data: { state: "refunded" },
    });
    await tx.order.update({ where: { id: refund.payment.orderId }, data: { status: "refunded" } });
    await tx.orderItem.updateMany({
      where: { orderId: refund.payment.orderId },
      data: { status: "refunded" },
    });
  }
  return updated;
}

/** PhaJay reports a completed payment as refunded. Close the tickets, give the places back, and
 *  finish the refund that was open for this payment, so nobody sends the money a second time.
 *  The caller holds the Payment and Order locks. */
async function settleProviderRefund(
  tx: Prisma.TransactionClient,
  paymentId: string,
  transactionId: string,
) {
  // Check-in locks the ticket too, so nobody is let in while it is being closed.
  await tx.$queryRaw`SELECT i.id FROM "OrderItem" i JOIN "Payment" p ON p."orderId" = i."orderId" WHERE p.id = ${paymentId}::uuid ORDER BY i.id FOR UPDATE OF i`;
  const payment = await tx.payment.findUniqueOrThrow({
    where: { id: paymentId },
    include: { order: { include: { user: true } } },
  });
  const open = await tx.refund.findFirst({
    where: {
      paymentId,
      status: { in: ["pending_approval", "approved", "processing", "failed"] },
    },
    orderBy: { createdAt: "desc" },
  });
  // Approving a refund already gave the places back; a late payment never held any.
  if (payment.order.status === "confirmed")
    await releaseOrderStock(tx, payment.orderId, ["valid", "pending"]);
  const refund =
    open ??
    (await tx.refund.create({
      data: {
        paymentId,
        amountKip: payment.amountKip,
        currency: payment.currency,
        reason: "Refunded by the payment provider",
        status: "processing",
      },
    }));
  await applyRefundStatus(tx, { ...refund, payment: { orderId: payment.orderId } }, "succeeded");
  await tx.auditLog.create({
    data: {
      action: "refund.reported_by_provider",
      entityType: "Refund",
      entityId: refund.id,
      metadata: {
        transactionId,
        orderNumber: payment.order.orderNumber,
        previousStatus: open?.status ?? null,
      },
    },
  });
}

/** Apply a payment the provider has confirmed as paid. The signed webhook and the status poll
 *  both go through here, so a late payment is handled the same way whichever arrives first.
 *  Idempotent: running it again repairs a missing late-payment refund but never repeats effects. */
async function settlePaidPayment(
  tx: Prisma.TransactionClient,
  paymentId: string,
  transactionId: string,
  source: "webhook" | "status_poll",
): Promise<{ isPaid: boolean }> {
  await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId}::uuid FOR UPDATE`;
  const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
  await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${payment.orderId}::uuid FOR UPDATE`;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: payment.orderId },
    include: { user: true },
  });
  // Money already went back; a replayed "paid" event must not reopen it.
  if (payment.state === "refunded") return { isPaid: false };

  const newlyCompleted = payment.state !== "completed";
  if (newlyCompleted)
    await tx.payment.update({
      where: { id: payment.id },
      data: { providerTransactionId: transactionId, state: "completed", verifiedAt: new Date() },
    });

  let isPaid = order.status === "confirmed";
  if (order.status === "pending" && order.expiresAt > new Date()) {
    await tx.order.update({
      where: { id: order.id },
      data: { status: "confirmed", paidAt: new Date() },
    });
    await tx.orderItem.updateMany({
      where: { orderId: order.id, status: "pending" },
      data: { status: "valid" },
    });
    await createNotification(
      order.user.authId,
      {
        type: "ticket",
        title: "Payment confirmed",
        titleLo: "ຊຳລະເງິນສຳເລັດ",
        message: `We received your payment for ${order.eventTitle} (${order.orderNumber}). Your tickets are in My Tickets.`,
        messageLo: `ໄດ້ຮັບການຊຳລະເງິນສຳລັບ ${order.eventTitle} (${order.orderNumber}) ແລ້ວ. ປີ້ຂອງທ່ານຢູ່ໃນ ປີ້ຂອງຂ້ອຍ.`,
        data: { eventId: order.eventId, orderId: order.id, transactionId },
      },
      tx,
    );
    const host = await tx.event.findUnique({
      where: { id: order.eventId },
      select: {
        dateType: true,
        organizer: { select: { user: { select: { id: true, authId: true } } } },
      },
    });
    const hostUid = host?.organizer.user.authId;
    if (hostUid && hostUid !== order.user.authId) {
      const tickets = await tx.orderItem.count({ where: { orderId: order.id } });
      await createNotification(
        hostUid,
        {
          type: "ticket",
          title: "New ticket order",
          titleLo: "ມີຄຳສັ່ງຊື້ປີ້ໃໝ່",
          message: `${order.orderNumber}: ${tickets} ticket(s) for ${order.eventTitle}, paid.`,
          messageLo: `${order.orderNumber}: ປີ້ ${tickets} ໃບ ສຳລັບ ${order.eventTitle}, ຊຳລະແລ້ວ.`,
          data: { eventId: order.eventId, orderId: order.id },
        },
        tx,
      );
      // Queued in this transaction and sent afterwards, so WhatsApp never affects the payment.
      await queueOrderWhatsApp(tx, {
        organizerUserId: host.organizer.user.id,
        orderId: order.id,
        orderNumber: order.orderNumber,
        eventTitle: order.eventTitle,
        tickets,
        totalKip: order.totalKip,
        isBooking: host.dateType === "booking",
        selectedDate: order.selectedDate,
        selectedTime: order.selectedTime,
      });
    }
    isPaid = true;
  } else if (order.status === "pending" || order.status === "cancelled") {
    // The hold ran out before the money arrived. If the expiry job has not run yet, expire the
    // order now so it cannot later be cancelled without a refund.
    if (order.status === "pending") {
      await releaseOrderStock(tx, order.id);
      await tx.order.update({ where: { id: order.id }, data: { status: "cancelled" } });
      await tx.orderItem.updateMany({ where: { orderId: order.id }, data: { status: "void" } });
      await tx.auditLog.create({
        data: { action: "order.expired", entityType: "Order", entityId: order.id },
      });
    }
    const prior = await tx.refund.findFirst({ where: { paymentId: payment.id } });
    if (!prior)
      await tx.refund.create({
        data: {
          paymentId: payment.id,
          amountKip: payment.amountKip,
          currency: payment.currency,
          reason: "Payment completed after the order expired",
        },
      });
  }

  if (newlyCompleted)
    await tx.auditLog.create({
      data: {
        action: "payment.verified",
        entityType: "Payment",
        entityId: payment.id,
        metadata: { transactionId, orderNumber: order.orderNumber, source },
      },
    });
  return { isPaid };
}

class PaymentService {
  private provider: PaymentProvider | null = null;

  /** Called by a provider-specific adapter during application startup. */
  registerProvider(provider: PaymentProvider) {
    if (!env.payment.credentialsComplete || env.payment.provider !== provider.id)
      throw new Error("Payment provider does not match complete server configuration");
    this.provider = provider;
  }

  configureFromEnvironment() {
    if (!env.payment.credentialsComplete) return;
    if (env.payment.provider !== "phajay")
      throw new Error(`Unsupported payment provider: ${env.payment.provider}`);
    this.registerProvider(
      new PhajayProvider({
        baseUrl: env.payment.apiBaseUrl,
        apiKey: env.payment.apiKey,
        webhookSecret: env.payment.webhookSecret,
        environment: env.payment.environment,
      }),
    );
  }

  private requireProvider() {
    if (!this.provider) throw new HttpError(503, "Payment provider integration is not configured");
    return this.provider;
  }

  getReadiness() {
    const ready = env.payment.credentialsComplete && this.provider !== null;
    return {
      configured: env.payment.credentialsComplete,
      adapterRegistered: this.provider !== null,
      provider: this.provider?.id ?? null,
      environment: env.payment.environment,
      checkoutEnabled: ready,
      refundsEnabled: ready,
      payout: {
        mode: env.payment.payoutMode,
        providerManaged: ready && env.payment.payoutMode === "split_payment",
        requiresPortalConfiguration: env.payment.payoutMode === "split_payment",
      },
    };
  }

  async createCheckoutForOrder(orderId: string, paymentMethod?: PaymentCheckoutMethod) {
    const provider = this.requireProvider();
    const payment = await db.payment.findFirst({
      where: { orderId },
      include: { order: true },
      orderBy: { createdAt: "desc" },
    });
    if (!payment || payment.state !== "pending" || payment.order.status !== "pending")
      throw new HttpError(409, "Order is not awaiting payment");
    if (payment.order.expiresAt <= new Date()) throw new HttpError(409, "Order has expired");
    const result = await provider.createCheckout({
      merchantReference: payment.order.orderNumber,
      amountKip: payment.amountKip,
      currency: payment.currency,
      idempotencyKey: payment.idempotencyKey,
      returnUrl: "",
      paymentMethod,
    });
    if (result.transactionId)
      await db.payment.update({
        where: { id: payment.id },
        data: { providerTransactionId: result.transactionId },
      });
    return {
      provider: provider.id,
      transactionId: result.transactionId,
      checkoutUrl: result.checkoutUrl,
      deepLink: result.deepLink ?? null,
      qrCode: result.qrCode ?? null,
      expiresAt: payment.order.expiresAt.toISOString(),
    };
  }

  async recordWebhook(
    rawBody: Buffer,
    headers: IncomingHttpHeaders,
  ): Promise<{ txId: string | null; isPaid: boolean; status: string }> {
    const provider = this.requireProvider();
    const verified = await provider.verifyWebhook({
      rawBody,
      headers,
      webhookSecret: env.payment.webhookSecret,
    });
    const result = await db.$transaction(async (tx) => {
      const existing = await tx.payment.findFirst({
        where: {
          provider: provider.id,
          OR: [
            { providerTransactionId: verified.transactionId },
            ...(verified.linkCode ? [{ providerTransactionId: verified.linkCode }] : []),
            { order: { orderNumber: verified.merchantReference } },
          ],
        },
        select: { id: true },
      });
      if (!existing) throw new HttpError(404, "Payment order was not found");
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${existing.id}::uuid FOR UPDATE`;
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: existing.id },
        include: { order: { include: { user: true } } },
      });
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${payment.orderId}::uuid FOR UPDATE`;
      // A card payment reported in another currency (PhaJay cards settle in USD) cannot be
      // compared with the LAK total. Accept it only for the exact transaction PhaJay created
      // for this order's card link, whose amount our server set.
      const foreignCardPayment =
        verified.isCardPayment === true && verified.currency !== payment.currency;
      if (foreignCardPayment) {
        if (
          !payment.providerTransactionId ||
          (payment.providerTransactionId !== verified.transactionId &&
            payment.providerTransactionId !== verified.linkCode)
        )
          throw new HttpError(409, "PhaJay card payment does not match this order's card link");
      } else if (verified.amountKip !== payment.amountKip || verified.currency !== payment.currency)
        throw new HttpError(409, "PhaJay payment amount or currency does not match the order");
      if (
        payment.providerTransactionId &&
        payment.providerTransactionId !== verified.transactionId &&
        payment.providerTransactionId !== verified.merchantReference &&
        payment.providerTransactionId !== verified.linkCode
      )
        throw new HttpError(409, "PhaJay transaction does not match this payment");

      if (verified.outcome === "paid") {
        const { isPaid } = await settlePaidPayment(
          tx,
          payment.id,
          verified.transactionId,
          "webhook",
        );
        return {
          txId: verified.transactionId,
          isPaid,
          status: payment.state === "refunded" ? "refunded" : "completed",
        };
      }

      const state =
        verified.outcome === "refunded"
          ? ("refunded" as const)
          : verified.outcome === "failed"
            ? ("failed" as const)
            : ("pending" as const);
      // Webhooks can arrive late, out of order, or be resent. A settled payment only moves
      // forward to refunded; a stale "pending" or "failed" event must not undo it.
      if (payment.state === "refunded" || (payment.state === "completed" && state !== "refunded"))
        return {
          txId: verified.transactionId,
          isPaid: payment.state === "completed" && payment.order.status === "confirmed",
          status: payment.state,
        };
      if (payment.state === "completed") {
        // PhaJay sent the money back, for example from its own portal: the ticket stops too.
        await settleProviderRefund(tx, payment.id, verified.transactionId);
        return { txId: verified.transactionId, isPaid: false, status: state };
      }
      await tx.payment.update({
        where: { id: payment.id },
        data: { providerTransactionId: verified.transactionId, state },
      });
      return { txId: verified.transactionId, isPaid: false, status: state };
    });
    if (result.isPaid) kickWhatsAppOutbox();
    return result;
  }

  /** Send an approved refund to PhaJay, or retry one PhaJay reported as failed. */
  async executeApprovedRefund(refundId: string, adminUid: string) {
    const provider = this.requireProvider();
    const actor = await db.user.findUnique({ where: { authId: adminUid } });
    if (actor?.role !== "admin") throw new HttpError(403, "Admins only");
    const refund = await db.refund.findUnique({
      where: { id: refundId },
      include: { payment: true },
    });
    if (!refund) throw new HttpError(404, "Refund not found");
    if (refund.status === "succeeded") return refund;
    if (refund.status === "processing") return refund;
    if (refund.status !== "approved" && refund.status !== "failed")
      throw new HttpError(409, "Refund is not approved");
    if (!refund.payment.providerTransactionId)
      throw new HttpError(409, "Payment has no provider transaction ID");
    if (refund.amountKip !== refund.payment.amountKip)
      throw new HttpError(422, "PhaJay only supports a full transaction refund");

    const retry = refund.status === "failed";
    if (retry && refund.providerRefundId) {
      // PhaJay refunds by transaction and does not take our idempotency key, so before sending
      // the money again, make sure the earlier attempt really failed and did not go through late.
      const latest = await provider.checkRefund(refund.providerRefundId);
      if (latest.status !== "failed")
        return db.$transaction(async (tx) => {
          const updated = await applyRefundStatus(tx, refund, latest.status);
          await tx.auditLog.create({
            data: {
              actorId: actor.id,
              action: "refund.provider_status_synced",
              entityType: "Refund",
              entityId: refund.id,
              metadata: { providerRefundId: refund.providerRefundId, status: latest.status },
            },
          });
          return updated;
        });
    }

    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${refund.paymentId}::uuid FOR UPDATE`;
      if (retry) {
        const payment = await tx.payment.findUniqueOrThrow({ where: { id: refund.paymentId } });
        if (payment.state !== "completed")
          throw new HttpError(
            409,
            "This payment is no longer settled; it cannot be refunded again",
          );
        // Another refund for the same payment (e.g. created when the event was cancelled) must
        // not be sent alongside this one.
        const other = await tx.refund.count({
          where: {
            paymentId: refund.paymentId,
            id: { not: refund.id },
            status: { in: ["pending_approval", "approved", "processing", "succeeded"] },
          },
        });
        if (other > 0)
          throw new HttpError(
            409,
            "Another refund for this payment is already open. Reject one of them before retrying.",
          );
      }
      const claimed = await tx.refund.updateMany({
        where: { id: refund.id, status: refund.status },
        // Forget the earlier attempt's ID while this one is in flight. If the reply is lost, a
        // status check on the old ID would say "failed" and invite sending the money twice.
        data: { status: "processing", providerRefundId: null },
      });
      if (claimed.count !== 1) throw new HttpError(409, "Refund execution is already in progress");
    });
    // If the provider received the request but its response is lost, this stays
    // in processing. That fail-safe prevents a duplicate money movement.
    let result: Awaited<ReturnType<PaymentProvider["refund"]>>;
    try {
      result = await provider.refund({
        transactionId: refund.payment.providerTransactionId,
        amountKip: refund.amountKip,
        currency: refund.currency,
        idempotencyKey: refund.idempotencyKey,
      });
    } catch (error) {
      const refused = error instanceof ProviderRefusedError;
      await db.$transaction(async (tx) => {
        // A clear refusal moved no money, so the admin can fix the cause and retry.
        if (refused)
          await tx.refund.updateMany({
            where: { id: refund.id, status: "processing", providerRefundId: null },
            data: { status: "failed", providerRefundId: refund.providerRefundId },
          });
        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: refused ? "refund.refused_by_provider" : "refund.provider_reply_lost",
            entityType: "Refund",
            entityId: refund.id,
            metadata: {
              error: error instanceof Error ? error.message : "Unknown error",
              ...(refund.providerRefundId
                ? { previousProviderRefundId: refund.providerRefundId }
                : {}),
            },
          },
        });
      });
      if (refused) throw error;
      throw new HttpError(
        502,
        "PhaJay did not confirm this refund. Check the PhaJay portal before doing anything else; if the money was sent there, record it as an outside refund.",
      );
    }
    return db.$transaction(async (tx) => {
      const updated = await applyRefundStatus(
        tx,
        { ...refund, status: "processing" },
        result.status,
        result.refundId,
      );
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: retry ? "refund.retried_with_provider" : "refund.submitted_to_provider",
          entityType: "Refund",
          entityId: refund.id,
          metadata: {
            providerRefundId: result.refundId,
            status: result.status,
            ...(retry ? { previousProviderRefundId: refund.providerRefundId } : {}),
          },
        },
      });
      return updated;
    });
  }

  async syncRefund(refundId: string, adminUid: string) {
    const provider = this.requireProvider();
    const refund = await db.refund.findUnique({
      where: { id: refundId },
      include: { payment: true },
    });
    if (!refund) throw new HttpError(404, "Refund not found");
    if (!refund.providerRefundId) throw new HttpError(409, "Refund was not submitted to PhaJay");
    const result = await provider.checkRefund(refund.providerRefundId);
    return db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { authId: adminUid } });
      if (actor?.role !== "admin") throw new HttpError(403, "Admins only");
      // The answer is about the refund as it was when we asked. If it was finished or sent again
      // meanwhile, that newer state stays.
      const claimed = await tx.refund.updateMany({
        where: {
          id: refund.id,
          status: { in: ["processing", "failed"] },
          providerRefundId: refund.providerRefundId,
        },
        data: { updatedAt: new Date() },
      });
      if (claimed.count !== 1) return tx.refund.findUniqueOrThrow({ where: { id: refund.id } });
      const updated = await applyRefundStatus(tx, refund, result.status);
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "refund.provider_status_synced",
          entityType: "Refund",
          entityId: refund.id,
          metadata: { providerRefundId: refund.providerRefundId, status: result.status },
        },
      });
      return updated;
    });
  }
  /**
   * Record a refund an admin already made outside Pasopkan, e.g. in the PhaJay portal.
   * No money moves here: the refund is marked succeeded and the tickets and payout follow,
   * so Pasopkan never sends a second refund for the same payment.
   */
  async markRefundedExternally(
    refundId: string,
    adminUid: string,
    input: { reference: string; note?: string },
  ) {
    return db.$transaction(async (tx) => {
      const actor = await tx.user.findUnique({ where: { authId: adminUid } });
      if (actor?.role !== "admin") throw new HttpError(403, "Admins only");
      const initial = await tx.refund.findUnique({ where: { id: refundId } });
      if (!initial) throw new HttpError(404, "Refund not found");
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${initial.paymentId}::uuid FOR UPDATE`;
      const refund = await tx.refund.findUniqueOrThrow({
        where: { id: refundId },
        include: { payment: true },
      });
      // PhaJay's reply was lost, so there is no refund ID to check. Once the request can no
      // longer be running, the admin settles it by hand from the PhaJay portal.
      const replyLost = refund.status === "processing" && !refund.providerRefundId;
      if (replyLost && Date.now() - refund.updatedAt.getTime() < REFUND_REPLY_WAIT_MS)
        throw new HttpError(409, "This refund is still being sent. Try again in 2 minutes.");
      if (refund.status === "processing" && !replyLost)
        throw new HttpError(
          409,
          "Pasopkan already sent this refund to PhaJay. Use Check status instead.",
        );
      if (refund.status !== "approved" && refund.status !== "failed" && !replyLost)
        throw new HttpError(409, "Approve the refund first, then record the outside refund");
      if (refund.payment.state !== "completed")
        throw new HttpError(409, "This payment is no longer settled");
      const updated = await applyRefundStatus(tx, refund, "succeeded");
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: "refund.marked_external",
          entityType: "Refund",
          entityId: refund.id,
          metadata: {
            reference: input.reference,
            ...(input.note ? { note: input.note } : {}),
            previousStatus: refund.status,
            amountKip: refund.amountKip,
          },
        },
      });
      return updated;
    });
  }

  /**
   * Background check: ask PhaJay about refunds that have been processing for a while, so
   * buyers hear the outcome without an admin clicking "Check status". Refunds whose PhaJay
   * reply was lost (no refund ID) are left for an admin to look into.
   */
  async syncProcessingRefunds(limit = 25) {
    const provider = this.provider;
    if (!provider) return { checked: 0, settled: 0 };
    const due = await db.refund.findMany({
      where: {
        status: "processing",
        providerRefundId: { not: null },
        updatedAt: { lt: new Date(Date.now() - 5 * 60_000) },
      },
      include: { payment: true },
      orderBy: { updatedAt: "asc" },
      take: limit,
    });
    let settled = 0;
    for (const refund of due) {
      try {
        const result = await provider.checkRefund(refund.providerRefundId!);
        await db.$transaction(async (tx) => {
          const claimed = await tx.refund.updateMany({
            where: { id: refund.id, status: "processing" },
            data: { updatedAt: new Date() },
          });
          if (claimed.count !== 1) return;
          await applyRefundStatus(tx, refund, result.status);
          if (result.status !== "processing") {
            settled += 1;
            await tx.auditLog.create({
              data: {
                action: "refund.provider_status_synced",
                entityType: "Refund",
                entityId: refund.id,
                metadata: {
                  providerRefundId: refund.providerRefundId,
                  status: result.status,
                  source: "automatic",
                },
              },
            });
          }
        });
      } catch (err) {
        logger.error(
          `[refunds] automatic status check failed for ${refund.id}: ${(err as Error).message}`,
        );
      }
    }
    return { checked: due.length, settled };
  }

  /** Ask PhaJay about one unpaid payment and settle it when the money has arrived. */
  private async settleIfPaid(payment: {
    id: string;
    providerTransactionId: string | null;
    amountKip: number;
    currency: string;
  }): Promise<boolean> {
    if (!this.provider || !payment.providerTransactionId) return false;
    const checked = await this.provider.checkTransaction(payment.providerTransactionId);
    // The lookup is by this payment's own transaction ID, so a card payment reported in
    // USD is accepted without comparing it with the LAK total (see recordWebhook).
    const foreignCardPayment =
      checked.isCardPayment === true &&
      checked.currency !== undefined &&
      checked.currency !== payment.currency;
    const amountMatches =
      foreignCardPayment ||
      checked.amountKip === undefined ||
      checked.amountKip === payment.amountKip;
    const currencyMatches =
      foreignCardPayment || checked.currency === undefined || checked.currency === payment.currency;
    if (checked.outcome !== "paid" || !amountMatches || !currencyMatches) return false;
    const settledTxId = checked.transactionId || payment.providerTransactionId;
    await db.$transaction((tx) => settlePaidPayment(tx, payment.id, settledTxId, "status_poll"));
    kickWhatsAppOutbox();
    return true;
  }

  private settlingPending = false;

  /**
   * Background check: ask PhaJay about unpaid orders, so a guest who paid still gets the ticket
   * when the webhook is lost and the payment page was closed. Orders that just ran out of time
   * are asked too: money that arrived late is then put up for refund, as with a late webhook.
   */
  async settlePendingPayments() {
    // A slow round must not overlap the next one.
    if (!this.provider || this.settlingPending) return { checked: 0, settled: 0 };
    this.settlingPending = true;
    try {
      const minute = 60_000;
      const due = await db.payment.findMany({
        where: {
          provider: this.provider.id,
          state: "pending",
          providerTransactionId: { not: null },
          // The open payment page asks by itself; give it the first minute.
          createdAt: { lt: new Date(Date.now() - minute) },
          order: {
            status: { in: ["pending", "cancelled"] },
            expiresAt: { gt: new Date(Date.now() - 10 * minute) },
          },
        },
        select: { id: true, providerTransactionId: true, amountKip: true, currency: true },
        orderBy: { order: { expiresAt: "asc" } },
      });
      let settled = 0;
      const next = async () => {
        for (let payment = due.pop(); payment; payment = due.pop()) {
          try {
            if (await this.settleIfPaid(payment)) settled += 1;
          } catch (err) {
            logger.error(
              `[payments] automatic check failed for ${payment.id}: ${(err as Error).message}`,
            );
          }
        }
      };
      const checked = due.length;
      due.reverse();
      await Promise.all(Array.from({ length: 5 }, next));
      return { checked, settled };
    } finally {
      this.settlingPending = false;
    }
  }

  async getPaymentStatus(transactionId: string, uid?: string) {
    if (!uid) throw new HttpError(401, "Sign in to view payment status");
    const isUuid = UUID_REGEX.test(transactionId);
    // Owner-scoped lookup; stored states remain readable while the provider is
    // unconfigured, and live polling below only runs with a registered adapter.
    const payment = await db.payment.findFirst({
      where: {
        ...(env.payment.provider ? { provider: env.payment.provider } : {}),
        order: { user: { authId: uid } },
        OR: [
          { providerTransactionId: transactionId },
          { order: { orderNumber: transactionId } },
          ...(isUuid ? [{ orderId: transactionId }, { id: transactionId }] : []),
        ],
      },
      include: { order: { include: { user: true } } },
    });
    if (!payment) throw new HttpError(404, "Payment not found");

    if (payment.state === "pending") {
      try {
        if (await this.settleIfPaid(payment))
          return {
            status: "COMPLETED",
            verified: true,
            orderId: payment.orderId,
            orderNumber: payment.order.orderNumber,
          };
      } catch {
        // Ignore transient provider poll errors and return the stored payment state.
      }
    }

    return {
      status: payment.state.toUpperCase(),
      verified: payment.state === "completed" && payment.verifiedAt !== null,
      orderId: payment.orderId,
      orderNumber: payment.order.orderNumber,
    };
  }
}
export const paymentService = new PaymentService();
