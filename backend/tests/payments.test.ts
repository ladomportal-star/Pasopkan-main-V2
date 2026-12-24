import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { env } from "../src/config/env.ts";
import { paymentService } from "../src/services/payment.service.ts";
import { ProviderRefusedError, type PaymentProvider } from "../src/services/payment-provider.ts";
import { releaseExpiredOrders } from "../src/services/ticket.service.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
const app = createApp();

/** A stand-in provider: the webhook body is trusted as already verified, and the status
 *  poll answers whatever `pollResult` holds. Signature checks are covered in phajay-provider tests. */
let pollResult: Awaited<ReturnType<PaymentProvider["checkTransaction"]>> | null = null;
const fakeProvider: PaymentProvider = {
  id: "phajay",
  verifyWebhook: async ({ rawBody }) => JSON.parse(rawBody.toString("utf8")),
  createCheckout: async () => ({ transactionId: null, checkoutUrl: null }),
  checkTransaction: async (transactionId) => pollResult ?? { outcome: "pending", transactionId },
  refund: async () => {
    refundCalls += 1;
    if (refundError) throw refundError;
    return { refundId: `R${refundCalls}`, status: refundResult };
  },
  checkRefund: async () => ({ status: checkRefundResult }),
};
type RefundState = "succeeded" | "processing" | "failed";
let refundCalls = 0;
let refundError: Error | null = null;
let refundResult: RefundState = "processing";
let checkRefundResult: RefundState = "processing";
const providerSlot = paymentService as unknown as { provider: PaymentProvider | null };
const paymentEnv = env.payment as { provider: string };

async function pendingOrder(buyer: string) {
  const event = await createEvent(app, await as(`${buyer}-host`), {
    tiers: [{ name: "General", priceKip: 100000, quantityTotal: 5 }],
  });
  const res = await request(app)
    .post("/api/tickets")
    .set(await as(buyer))
    .send({ eventId: event.id, tierId: event.tiers[0].id, quantity: 2 });
  expect(res.status).toBe(200);
  expect(res.body.order.status).toBe("pending");
  return {
    order: res.body.order as { id: string; orderNumber: string },
    tierId: event.tiers[0].id,
  };
}
const webhook = (orderNumber: string, transactionId: string, status: string, amountKip = 200000) =>
  paymentService.recordWebhook(
    Buffer.from(
      JSON.stringify({
        transactionId,
        merchantReference: orderNumber,
        amountKip,
        currency: "LAK",
        outcome: status,
      }),
    ),
    {},
  );
const expire = (orderId: string) =>
  db.$executeRaw`UPDATE "Order" SET "expiresAt" = now() - interval '1 second' WHERE id = ${orderId}::uuid`;

describe("payment settlement", () => {
  beforeEach(() => {
    providerSlot.provider = fakeProvider;
    paymentEnv.provider = "phajay";
    pollResult = null;
    refundCalls = 0;
    refundResult = "processing";
    checkRefundResult = "processing";
  });
  afterEach(() => {
    providerSlot.provider = null;
    paymentEnv.provider = "";
  });

  it("confirms a paid order inside its hold", async () => {
    const { order } = await pendingOrder("settle-ok");
    const result = await webhook(order.orderNumber, "TX-OK", "paid");
    expect(result.isPaid).toBe(true);
    const row = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true },
    });
    expect(row.status).toBe("confirmed");
    expect(row.items.every((i) => i.status === "valid")).toBe(true);

    // The buyer gets one "Payment confirmed" notice (no stale "awaiting payment" notice),
    // and the organizer hears about the paid order.
    const buyer = await db.notification.findMany({ where: { user: { authId: "settle-ok" } } });
    expect(buyer.map((n) => n.title)).toEqual(["Payment confirmed"]);
    expect(buyer[0].titleLo).toBeTruthy();
    const host = await db.notification.findMany({
      where: { user: { authId: "settle-ok-host" } },
    });
    expect(host.map((n) => n.title)).toEqual(["New ticket order"]);
    expect(host[0].message).toContain("2 ticket");

    // A repeated webhook does not notify twice.
    await webhook(order.orderNumber, "TX-OK", "paid");
    expect(await db.notification.count({ where: { user: { authId: "settle-ok" } } })).toBe(1);
  });

  it("refunds a payment that lands after the hold ends but before the expiry job runs", async () => {
    const { order, tierId } = await pendingOrder("settle-late");
    await expire(order.id);

    const result = await webhook(order.orderNumber, "TX-LATE", "paid");
    expect(result.isPaid).toBe(false);

    const row = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true },
    });
    expect(row.status).toBe("cancelled");
    expect(row.items.every((i) => i.status === "void")).toBe(true);
    const payment = await db.payment.findFirstOrThrow({
      where: { orderId: order.id },
      include: { refunds: true },
    });
    expect(payment.state).toBe("completed");
    expect(payment.refunds).toHaveLength(1);
    expect(payment.refunds[0].amountKip).toBe(200000);
    // Stock is returned exactly once, even after the expiry job runs.
    await releaseExpiredOrders();
    expect((await db.ticketTier.findUniqueOrThrow({ where: { id: tierId } })).quantitySold).toBe(0);
  });

  it("queues a refund when the status poll settles an already-cancelled order", async () => {
    const { order } = await pendingOrder("settle-poll");
    await db.payment.updateMany({
      where: { orderId: order.id },
      data: { providerTransactionId: "TX-POLL" },
    });
    await expire(order.id);
    await releaseExpiredOrders();

    pollResult = { outcome: "paid", transactionId: "TX-POLL", amountKip: 200000, currency: "LAK" };
    await paymentService.getPaymentStatus("TX-POLL", "settle-poll");
    // The webhook that follows must not skip the refund because the payment is already completed.
    await webhook(order.orderNumber, "TX-POLL", "paid");

    const payment = await db.payment.findFirstOrThrow({
      where: { orderId: order.id },
      include: { refunds: true },
    });
    expect(payment.state).toBe("completed");
    expect(payment.refunds).toHaveLength(1);
  });

  // The guest closed the payment page and PhaJay's webhook never came.
  describe("a payment nobody told us about", () => {
    const paidAtBank = async (buyer: string, tx: string) => {
      const { order } = await pendingOrder(buyer);
      await db.$executeRaw`UPDATE "Payment" SET "providerTransactionId" = ${tx}, "createdAt" = now() - interval '2 minutes' WHERE "orderId" = ${order.id}::uuid`;
      return order.id;
    };
    const status = async (id: string) =>
      (await db.order.findUniqueOrThrow({ where: { id } })).status;
    /** PhaJay answers for these transactions only; any other is still unpaid. */
    const bank = (paid: string[], broken: string[] = []) => {
      const asked: string[] = [];
      providerSlot.provider = {
        ...fakeProvider,
        checkTransaction: async (transactionId) => {
          asked.push(transactionId);
          if (broken.includes(transactionId)) throw new Error("PhaJay is not answering");
          return paid.includes(transactionId)
            ? { outcome: "paid", transactionId, amountKip: 200000, currency: "LAK" }
            : { outcome: "pending", transactionId };
        },
      };
      return asked;
    };

    it("is found by the server, even when another check fails", async () => {
      const broken = await paidAtBank("quiet-broken", "TX-Q0");
      const paid = await paidAtBank("quiet-paid", "TX-Q1");
      const unpaid = await paidAtBank("quiet-unpaid", "TX-Q2");
      bank(["TX-Q1"], ["TX-Q0"]);

      await paymentService.settlePendingPayments();

      expect(await status(paid)).toBe("confirmed");
      expect(await status(unpaid)).toBe("pending");
      expect(await status(broken)).toBe("pending");
      // A second round does not repeat anything.
      await paymentService.settlePendingPayments();
      expect(await db.notification.count({ where: { user: { authId: "quiet-paid" } } })).toBe(1);
    });

    it("is refunded when the time ran out first, and old orders are left alone", async () => {
      const late = await paidAtBank("quiet-late", "TX-Q3");
      const old = await paidAtBank("quiet-old", "TX-Q4");
      await expire(late);
      await db.$executeRaw`UPDATE "Order" SET "expiresAt" = now() - interval '1 day' WHERE id = ${old}::uuid`;
      await releaseExpiredOrders();
      const asked = bank(["TX-Q3", "TX-Q4"]);

      await paymentService.settlePendingPayments();

      expect(await status(late)).toBe("cancelled");
      expect(await db.refund.count({ where: { payment: { orderId: late } } })).toBe(1);
      expect(asked).toContain("TX-Q3");
      expect(asked).not.toContain("TX-Q4");
    });

    it("does not settle an amount that is not the order's", async () => {
      const id = await paidAtBank("quiet-short", "TX-Q5");
      providerSlot.provider = {
        ...fakeProvider,
        checkTransaction: async (transactionId) => ({
          outcome: transactionId === "TX-Q5" ? "paid" : "pending",
          transactionId,
          amountKip: 1000,
          currency: "LAK",
        }),
      };
      await paymentService.settlePendingPayments();
      expect(await status(id)).toBe("pending");
    });
  });

  // PhaJay card payments (JDB / 2C2P) report the charge in USD, so the amount cannot be
  // compared with the LAK total: they settle only on the transaction PhaJay created for
  // this order's card link.
  const cardWebhook = (transactionId: string, outcome = "paid", currency = "USD") =>
    paymentService.recordWebhook(
      Buffer.from(
        JSON.stringify({
          transactionId,
          merchantReference: transactionId,
          amountKip: 9.5,
          currency,
          outcome,
          isCardPayment: true,
        }),
      ),
      {},
    );

  it("confirms a card payment reported in USD for this order's card link", async () => {
    const { order } = await pendingOrder("card-ok");
    await db.payment.updateMany({
      where: { orderId: order.id },
      data: { providerTransactionId: "CARD-TX-1" },
    });
    const result = await cardWebhook("CARD-TX-1");
    expect(result.isPaid).toBe(true);
    const row = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe("confirmed");
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(payment.amountKip).toBe(200000);
    expect(payment.currency).toBe("LAK");
  });

  it("confirms a card payment matched by the link code stored for this order", async () => {
    const { order } = await pendingOrder("card-link");
    await db.payment.updateMany({
      where: { orderId: order.id },
      data: { providerTransactionId: "CARD-LINK-1" },
    });
    const result = await paymentService.recordWebhook(
      Buffer.from(
        JSON.stringify({
          transactionId: "CARD-SETTLED-1",
          linkCode: "CARD-LINK-1",
          merchantReference: "CARD-SETTLED-1",
          amountKip: 9.5,
          currency: "USD",
          outcome: "paid",
          isCardPayment: true,
        }),
      ),
      {},
    );
    expect(result.isPaid).toBe(true);
    const row = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe("confirmed");
  });

  it("refuses a USD card payment that is not this order's card transaction", async () => {
    const { order } = await pendingOrder("card-other");
    await db.payment.updateMany({
      where: { orderId: order.id },
      data: { providerTransactionId: "CARD-TX-MINE" },
    });
    // Found by order number, but the transaction is not the one created for this order.
    await expect(
      paymentService.recordWebhook(
        Buffer.from(
          JSON.stringify({
            transactionId: "CARD-TX-SOMEONE-ELSE",
            merchantReference: order.orderNumber,
            amountKip: 9.5,
            currency: "USD",
            outcome: "paid",
            isCardPayment: true,
          }),
        ),
        {},
      ),
    ).rejects.toMatchObject({ status: 409 });
    const row = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(row.status).toBe("pending");
  });

  it("refuses a USD amount that does not say it is a card payment", async () => {
    const { order } = await pendingOrder("card-unmarked");
    await db.payment.updateMany({
      where: { orderId: order.id },
      data: { providerTransactionId: "TX-USD" },
    });
    await expect(
      paymentService.recordWebhook(
        Buffer.from(
          JSON.stringify({
            transactionId: "TX-USD",
            merchantReference: order.orderNumber,
            amountKip: 9,
            currency: "USD",
            outcome: "paid",
          }),
        ),
        {},
      ),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("settles a USD card payment through the status poll too", async () => {
    const { order } = await pendingOrder("card-poll");
    await db.payment.updateMany({
      where: { orderId: order.id },
      data: { providerTransactionId: "CARD-POLL" },
    });
    pollResult = {
      outcome: "paid",
      transactionId: "CARD-POLL",
      amountKip: 9.5,
      currency: "USD",
      isCardPayment: true,
    };
    const status = await paymentService.getPaymentStatus("CARD-POLL", "card-poll");
    expect(status.status).toBe("COMPLETED");
  });

  it("does not let a late failed or pending webhook undo a completed payment", async () => {
    const { order } = await pendingOrder("settle-replay");
    await webhook(order.orderNumber, "TX-REPLAY", "paid");
    await webhook(order.orderNumber, "TX-REPLAY", "failed");
    await webhook(order.orderNumber, "TX-REPLAY", "pending");
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    expect(payment.state).toBe("completed");
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "confirmed",
    );
  });
});

describe("sending refunds to PhaJay", () => {
  beforeEach(() => {
    providerSlot.provider = fakeProvider;
    paymentEnv.provider = "phajay";
    pollResult = null;
    refundCalls = 0;
    refundResult = "processing";
    checkRefundResult = "processing";
  });
  afterEach(() => {
    providerSlot.provider = null;
    paymentEnv.provider = "";
    refundError = null;
  });

  /** A paid order with an approved full refund, ready to send to PhaJay. */
  async function approvedRefund(buyer: string) {
    const { order } = await pendingOrder(buyer);
    await webhook(order.orderNumber, `TX-${buyer}`, "paid");
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const refund = await db.refund.create({
      data: {
        paymentId: payment.id,
        amountKip: payment.amountKip,
        reason: "Test",
        status: "approved",
      },
    });
    const adminUid = `${buyer}-admin`;
    await db.user.create({ data: { authId: adminUid, role: "admin" } });
    return { order, payment, refund, admin: await as(adminUid) };
  }
  const send = (refundId: string, admin: Record<string, string>) =>
    request(app).post(`/api/admin/refunds/${refundId}/execute`).set(admin);

  it("marks the payment refunded as soon as PhaJay confirms the refund", async () => {
    refundResult = "succeeded";
    const { order, payment, refund, admin } = await approvedRefund("refund-now");
    const res = await send(refund.id, admin);
    expect(res.status).toBe(200);
    expect(res.body.refund.status).toBe("succeeded");
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).state).toBe(
      "refunded",
    );
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("refunded");
    const notices = await db.notification.findMany({
      where: { user: { authId: "refund-now" }, title: "Refund sent" },
    });
    expect(notices).toHaveLength(1);
  });

  it("lets an admin retry a refund PhaJay reported as failed", async () => {
    refundResult = "failed";
    const { payment, refund, admin } = await approvedRefund("refund-retry");
    expect((await send(refund.id, admin)).body.refund.status).toBe("failed");
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).state).toBe(
      "completed",
    );

    // PhaJay still says the first attempt failed, so a second one is sent.
    checkRefundResult = "failed";
    refundResult = "succeeded";
    const retry = await send(refund.id, admin);
    expect(retry.status).toBe(200);
    expect(retry.body.refund).toMatchObject({ status: "succeeded", providerRefundId: "R2" });
    expect(refundCalls).toBe(2);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).state).toBe(
      "refunded",
    );
  });

  it("does not send the money twice when the failed attempt went through late", async () => {
    refundResult = "failed";
    const { payment, refund, admin } = await approvedRefund("refund-late");
    await send(refund.id, admin);

    checkRefundResult = "succeeded";
    const retry = await send(refund.id, admin);
    expect(retry.body.refund.status).toBe("succeeded");
    expect(refundCalls).toBe(1);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).state).toBe(
      "refunded",
    );
  });

  it("refuses a retry while another refund for the same payment is open", async () => {
    refundResult = "failed";
    const { payment, refund, admin } = await approvedRefund("refund-other");
    await send(refund.id, admin);
    await db.refund.create({
      data: { paymentId: payment.id, amountKip: payment.amountKip, reason: "Event cancelled" },
    });

    checkRefundResult = "failed";
    const retry = await send(refund.id, admin);
    expect(retry.status).toBe(409);
    expect(refundCalls).toBe(1);
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe("failed");
  });

  it("records a refund made outside Pasopkan without sending money", async () => {
    const { order, payment, refund, admin } = await approvedRefund("refund-outside");
    const res = await request(app)
      .post(`/api/admin/refunds/${refund.id}/mark-external`)
      .set(admin)
      .send({ reference: "PJ-PORTAL-123", note: "Refunded in the PhaJay portal" });
    expect(res.status).toBe(200);
    expect(res.body.refund.status).toBe("succeeded");
    expect(refundCalls).toBe(0);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).state).toBe(
      "refunded",
    );
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("refunded");
    const log = await db.auditLog.findFirstOrThrow({
      where: { action: "refund.marked_external", entityId: refund.id },
    });
    expect(log.metadata).toMatchObject({ reference: "PJ-PORTAL-123", previousStatus: "approved" });
    // It is final: the refund can no longer be sent to PhaJay.
    expect((await send(refund.id, admin)).body.refund.status).toBe("succeeded");
    expect(refundCalls).toBe(0);
  });

  it("refuses to record an outside refund that is unapproved or already with PhaJay", async () => {
    const { refund, admin } = await approvedRefund("refund-outside-no");
    const mark = () =>
      request(app)
        .post(`/api/admin/refunds/${refund.id}/mark-external`)
        .set(admin)
        .send({ reference: "X" });
    await db.refund.update({ where: { id: refund.id }, data: { status: "pending_approval" } });
    expect((await mark()).status).toBe(409);
    await db.refund.update({ where: { id: refund.id }, data: { status: "processing" } });
    expect((await mark()).status).toBe(409);
    expect(
      (await request(app).post(`/api/admin/refunds/${refund.id}/mark-external`).set(admin).send({}))
        .status,
    ).toBe(400);
  });

  it("checks refunds left processing and settles them automatically", async () => {
    const stale = await approvedRefund("refund-auto");
    const fresh = await approvedRefund("refund-auto-fresh");
    await send(stale.refund.id, stale.admin);
    await send(fresh.refund.id, fresh.admin);
    // Only refunds processing for more than a few minutes are checked.
    await db.$executeRaw`UPDATE "Refund" SET "updatedAt" = now() - interval '10 minutes' WHERE id = ${stale.refund.id}::uuid`;

    checkRefundResult = "succeeded";
    const result = await paymentService.syncProcessingRefunds();
    expect(result).toEqual({ checked: 1, settled: 1 });
    expect((await db.refund.findUniqueOrThrow({ where: { id: stale.refund.id } })).status).toBe(
      "succeeded",
    );
    expect((await db.payment.findUniqueOrThrow({ where: { id: stale.payment.id } })).state).toBe(
      "refunded",
    );
    expect((await db.refund.findUniqueOrThrow({ where: { id: fresh.refund.id } })).status).toBe(
      "processing",
    );
    expect(
      await db.notification.count({
        where: { user: { authId: "refund-auto" }, title: "Refund sent" },
      }),
    ).toBe(1);
  });

  it("lets an admin retry after PhaJay clearly refuses the refund", async () => {
    refundError = new ProviderRefusedError("Insufficient balance");
    const { refund, admin } = await approvedRefund("refund-refused");
    const res = await send(refund.id, admin);
    expect(res.status).toBe(502);
    expect(res.body.error).toContain("Insufficient balance");
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe("failed");

    refundError = null;
    refundResult = "succeeded";
    expect((await send(refund.id, admin)).body.refund.status).toBe("succeeded");
  });

  it("never resends when PhaJay's reply is lost, but lets the admin record the outcome", async () => {
    refundResult = "failed";
    const { payment, refund, admin } = await approvedRefund("refund-lost");
    await send(refund.id, admin);

    // The retry times out. A check on the first attempt's ID must not say this one failed.
    checkRefundResult = "failed";
    refundError = new Error("The operation was aborted due to timeout");
    expect((await send(refund.id, admin)).status).toBe(502);
    const row = await db.refund.findUniqueOrThrow({ where: { id: refund.id } });
    expect(row).toMatchObject({ status: "processing", providerRefundId: null });
    refundError = null;
    await send(refund.id, admin);
    expect(refundCalls).toBe(2);

    const mark = () =>
      request(app)
        .post(`/api/admin/refunds/${refund.id}/mark-external`)
        .set(admin)
        .send({ reference: "PJ-LOST" });
    expect((await mark()).status).toBe(409); // may still be on its way
    await db.$executeRaw`UPDATE "Refund" SET "updatedAt" = now() - interval '5 minutes' WHERE id = ${refund.id}::uuid`;
    expect((await mark()).body.refund.status).toBe("succeeded");
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).state).toBe(
      "refunded",
    );
  });

  it("does not resend a refund that is still processing", async () => {
    const { refund, admin } = await approvedRefund("refund-processing");
    await send(refund.id, admin);
    await send(refund.id, admin);
    expect(refundCalls).toBe(1);
  });
});
describe("a refund PhaJay reports by itself", () => {
  beforeEach(() => {
    providerSlot.provider = fakeProvider;
    paymentEnv.provider = "phajay";
    checkRefundResult = "processing";
  });
  afterEach(() => {
    providerSlot.provider = null;
    paymentEnv.provider = "";
  });
  const sold = async (tierId: string) =>
    (await db.ticketTier.findUniqueOrThrow({ where: { id: tierId } })).quantitySold;
  const stateOf = (orderId: string) =>
    db.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, payments: { include: { refunds: true } } },
    });

  it("closes the tickets and gives the places back, once", async () => {
    const { order, tierId } = await pendingOrder("portal-refund");
    await webhook(order.orderNumber, "TX-PORTAL", "paid");
    expect(await sold(tierId)).toBe(2);
    await webhook(order.orderNumber, "TX-PORTAL", "refunded");
    await webhook(order.orderNumber, "TX-PORTAL", "refunded");
    // A replayed "paid" message does not reopen it.
    await webhook(order.orderNumber, "TX-PORTAL", "paid");

    const after = await stateOf(order.id);
    expect(after.status).toBe("refunded");
    expect(after.items.map((item) => item.status)).toEqual(["refunded", "refunded"]);
    expect(after.payments[0].state).toBe("refunded");
    expect(after.payments[0].refunds).toMatchObject([{ status: "succeeded", amountKip: 200000 }]);
    expect(await sold(tierId)).toBe(0);

    const gate = await request(app)
      .post("/api/checkins")
      .set(await as("portal-refund-host"))
      .send({ ticketCode: after.items[0].ticketCode });
    expect(gate.status).toBeGreaterThanOrEqual(400);
    expect(
      await db.notification.count({
        where: { user: { authId: "portal-refund" }, title: "Refund sent" },
      }),
    ).toBe(1);
  });

  it("finishes the refund that was already open instead of leaving it to be sent again", async () => {
    const { order, tierId } = await pendingOrder("portal-open");
    await webhook(order.orderNumber, "TX-OPEN", "paid");
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const refund = await db.refund.create({
      data: { paymentId: payment.id, amountKip: payment.amountKip, reason: "Asked by buyer" },
    });
    await db.user.create({ data: { authId: "portal-open-admin", role: "admin" } });
    const admin = await as("portal-open-admin");
    expect(
      (await request(app).post(`/api/admin/refunds/${refund.id}/approve`).set(admin)).status,
    ).toBe(200);
    expect(await sold(tierId)).toBe(0);

    await webhook(order.orderNumber, "TX-OPEN", "refunded");
    const after = await stateOf(order.id);
    expect(after.payments[0].refunds).toMatchObject([{ id: refund.id, status: "succeeded" }]);
    // Approving gave the places back already.
    expect(await sold(tierId)).toBe(0);
  });

  it("keeps a finished refund finished when an old status answer arrives", async () => {
    const { order } = await pendingOrder("sync-late");
    await webhook(order.orderNumber, "TX-SYNC", "paid");
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const refund = await db.refund.create({
      data: {
        paymentId: payment.id,
        amountKip: payment.amountKip,
        reason: "Test",
        status: "succeeded",
        providerRefundId: "R-DONE",
      },
    });
    await db.user.create({ data: { authId: "sync-late-admin", role: "admin" } });
    checkRefundResult = "failed";
    const res = await request(app)
      .post(`/api/admin/refunds/${refund.id}/sync`)
      .set(await as("sync-late-admin"));
    expect(res.status).toBe(200);
    expect(res.body.refund.status).toBe("succeeded");
    expect((await db.refund.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe(
      "succeeded",
    );
  });
});
describe("unconfigured payment provider fails closed", () => {
  it("does not accept unverified webhooks", async () => {
    const res = await request(app)
      .post("/api/webhook/payment")
      .send({ transactionId: "FORGED", status: "PAID" });
    expect(res.status).toBe(503);
  });
  it("requires authentication to read payment status", async () => {
    expect((await request(app).get("/api/payment/status/TXN")).status).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/payment/status/TXN")
          .set(await as("stranger"))
      ).status,
    ).toBe(404);
  });
  it("rejects client-provided transaction IDs during checkout", async () => {
    const event = await createEvent(app, await as("host"));
    const res = await request(app)
      .post("/api/tickets")
      .set(await as("buyer"))
      .send({ eventId: event.id, tierId: event.tiers[0].id, quantity: 1, paymentTxnId: "STOLEN" });
    expect(res.status).toBe(400);
  });
});
