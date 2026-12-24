import { randomUUID } from "node:crypto";
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";

// Receipts go to Supabase Storage, which tests do not have.
vi.mock("../src/services/media.service.ts", async (original) => {
  const actual = await original<typeof import("../src/services/media.service.ts")>();
  return {
    ...actual,
    uploadImage: (uid: string, dataUrl: string, visibility: "public" | "private") =>
      visibility === "private"
        ? Promise.resolve("storage://private-media/admin/00000000-0000-0000-0000-000000000000.png")
        : actual.uploadImage(uid, dataUrl, visibility),
  };
});
const RECEIPT = "data:image/png;base64,iVBORw0KGgo=";

const app = createApp();

async function admin(uid = `admin-${randomUUID()}`) {
  await db.user.create({ data: { authId: uid, email: `${uid}@test.local`, role: "admin" } });
  return as(uid);
}

/** A confirmed order of `tickets` General tickets with a provider-verified payment. */
async function paidOrder(eventId: string, tierId: string, buyerUid: string, tickets = 2) {
  const buyer = await db.user.upsert({
    where: { authId: buyerUid },
    create: { authId: buyerUid, email: `${buyerUid}@test.local` },
    update: {},
  });
  const totalKip = 100000 * tickets;
  const order = await db.order.create({
    data: {
      orderNumber: `ORD-${randomUUID().slice(0, 8)}`,
      userId: buyer.id,
      eventId,
      eventTitle: "That Luang Festival",
      status: "confirmed",
      subtotalKip: totalKip,
      totalKip,
      expiresAt: new Date(Date.now() + 900_000),
      paidAt: new Date(),
      items: {
        create: Array.from({ length: tickets }, () => ({
          tierId,
          tierName: "General",
          unitPriceKip: 100000,
          ticketCode: `PSK-${randomUUID().slice(0, 10)}`,
          status: "valid" as const,
        })),
      },
    },
  });
  await db.ticketTier.update({
    where: { id: tierId },
    data: { quantitySold: { increment: tickets } },
  });
  const payment = await db.payment.create({
    data: {
      orderId: order.id,
      provider: "phajay",
      providerTransactionId: randomUUID(),
      state: "completed",
      amountKip: totalKip,
      verifiedAt: new Date(),
    },
  });
  return { order, payment, buyerUid };
}

async function hostedEvent(hostUid = `host-${randomUUID()}`) {
  const host = await as(hostUid);
  const event = await createEvent(app, host);
  const general = event.tiers.find((tier) => tier.name === "General")!;
  await db.organizer.updateMany({
    where: { events: { some: { id: event.id } } },
    data: { bankName: "BCEL Bank", accountNumber: "0101234567", accountHolder: "HOST" },
  });
  return { event, general, host, hostUid };
}

describe("admin: event description sanitizing", () => {
  it("strips scripts and handlers but keeps editor formatting", async () => {
    const { host } = await hostedEvent();
    const created = await request(app)
      .post("/api/events")
      .set(host)
      .send({
        title: "XSS attempt",
        status: "draft",
        termsAccepted: true,
        description:
          '<p><b>Bold</b> <span style="color: #ff0000">red</span></p>' +
          '<img src=x onerror="alert(1)"><script>alert(2)</script>' +
          '<a href="javascript:alert(3)">bad</a> <a href="https://pasopkan.la">ok</a>' +
          '<iframe src="https://evil.example"></iframe>',
      });
    expect(created.status).toBe(201);
    const html: string = created.body.event.description;
    expect(html).not.toMatch(/onerror|<script|javascript:|<iframe/i);
    expect(html).toContain("<b>Bold</b>");
    expect(html).toContain('style="color:#ff0000"');
    expect(html).toContain('href="https://pasopkan.la"');
    expect(html).toContain('rel="noopener noreferrer"');

    const updated = await request(app)
      .put(`/api/events/${created.body.event.id}`)
      .set(host)
      .send({ description: '<p onclick="steal()">Hi</p>' });
    expect(updated.status).toBe(200);
    expect(updated.body.event.description).toBe("<p>Hi</p>");
  });
});

describe("admin: refunds", () => {
  it("refunds the whole payment only: no amount input, one refund per payment", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const { order, payment } = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);

    const withAmount = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, amountKip: 50000, reason: "Goodwill" });
    expect(withAmount.status).toBe(400);
    expect(await db.refund.count({ where: { paymentId: payment.id } })).toBe(0);

    const full = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, reason: "Customer request" });
    expect(full.status).toBe(201);
    expect(full.body.refund.amountKip).toBe(payment.amountKip);
    const second = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, reason: "Again" });
    expect(second.status).toBe(409);

    const approve = await request(app)
      .post(`/api/admin/refunds/${full.body.refund.id}/approve`)
      .set(adminAuth);
    expect(approve.status).toBe(200);
    const after = await db.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true },
    });
    expect(after.status).toBe("refunded");
    expect(after.items.every((item) => item.status === "refunded")).toBe(true);
    expect(
      (await db.ticketTier.findUniqueOrThrow({ where: { id: general.id } })).quantitySold,
    ).toBe(0);
  });

  it("refuses to approve an older partial refund request", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const { order, payment } = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    // A partial request created before this rule existed.
    const legacy = await db.refund.create({
      data: { paymentId: payment.id, amountKip: 50000, reason: "Legacy partial" },
    });
    const approve = await request(app)
      .post(`/api/admin/refunds/${legacy.id}/approve`)
      .set(adminAuth);
    expect(approve.status).toBe(409);
    expect(approve.body.error).toMatch(/full payment/);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "confirmed",
    );
    expect((await db.refund.findUniqueOrThrow({ where: { id: legacy.id } })).status).toBe(
      "pending_approval",
    );
  });

  it("cancelling an event creates one full refund per payment", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const fresh = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    const alreadyRequested = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    await db.refund.create({
      data: {
        paymentId: alreadyRequested.payment.id,
        amountKip: alreadyRequested.payment.amountKip,
        reason: "Buyer asked first",
      },
    });
    const cancel = await request(app).post(`/api/admin/events/${event.id}/cancel`).set(adminAuth);
    expect(cancel.status).toBe(200);
    const refunds = await db.refund.findMany({
      where: { paymentId: { in: [fresh.payment.id, alreadyRequested.payment.id] } },
    });
    expect(refunds).toHaveLength(2);
    expect(refunds.every((r) => r.amountKip === 200000)).toBe(true);

    // Each buyer and the organizer are told; a second cancel notifies nobody again.
    const orders = await db.order.findMany({
      where: { id: { in: [fresh.order.id, alreadyRequested.order.id] } },
      select: { userId: true },
    });
    const notes = await db.notification.findMany({
      where: { data: { path: ["eventId"], equals: event.id } },
    });
    for (const { userId } of orders) {
      const mine = notes.filter((n) => n.userId === userId);
      expect(mine).toHaveLength(1);
      expect(mine[0].title).toBe("Event cancelled");
      expect(mine[0].message).toMatch(/full refund/);
    }
    expect(notes.filter((n) => n.title === "Your event was cancelled")).toHaveLength(1);
    expect(
      (await request(app).post(`/api/admin/events/${event.id}/cancel`).set(adminAuth)).status,
    ).toBe(200);
    expect(
      await db.notification.count({ where: { data: { path: ["eventId"], equals: event.id } } }),
    ).toBe(3);
  });

  it("refuses to approve a refund once the organizer has been paid out", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const { order } = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    await db.eventPayout.create({
      data: { eventId: event.id, status: "paid", paidAt: new Date(), grossKip: 200000 },
    });
    const refund = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, reason: "Late request" });
    expect(refund.status).toBe(201);
    const approve = await request(app)
      .post(`/api/admin/refunds/${refund.body.refund.id}/approve`)
      .set(adminAuth);
    expect(approve.status).toBe(409);
    expect(approve.body.error).toMatch(/paid out/);
  });

  it("reports each outcome of a batch review instead of failing the whole batch", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const first = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const second = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const ids: string[] = [];
    for (const { order } of [first, second]) {
      const res = await request(app)
        .post("/api/admin/refunds")
        .set(adminAuth)
        .send({ reference: order.orderNumber, reason: "Batch" });
      ids.push(res.body.refund.id);
    }
    await request(app).post(`/api/admin/refunds/${ids[0]}/reject`).set(adminAuth);
    const batch = await request(app)
      .post("/api/admin/refunds/batch")
      .set(adminAuth)
      .send({ ids, action: "approve" });
    expect(batch.status).toBe(200);
    expect(batch.body.summary).toEqual({ succeeded: 1, failed: 1 });
    expect(batch.body.results).toEqual([
      expect.objectContaining({ id: ids[0], ok: false, error: "Refund already reviewed" }),
      expect.objectContaining({ id: ids[1], ok: true }),
    ]);
  });

  it("tells the buyer when a refund request is rejected", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const { order, buyerUid } = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    const refund = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, reason: "Changed mind" });
    const reject = await request(app)
      .post(`/api/admin/refunds/${refund.body.refund.id}/reject`)
      .set(adminAuth);
    expect(reject.status).toBe(200);

    const notices = await db.notification.findMany({ where: { user: { authId: buyerUid } } });
    const rejected = notices.find((n) => n.title === "Refund request not approved");
    expect(rejected).toBeDefined();
    expect(rejected!.messageLo).toBeTruthy();
    expect(rejected!.message).toContain(order.orderNumber);
  });

  it("refuses a buyer's refund request once the ticket was used, but an admin still can", async () => {
    const adminAuth = await admin();
    const { event, general, host } = await hostedEvent();
    await db.event.update({
      where: { id: event.id },
      data: { allowRefunds: true, startDate: new Date(Date.now() + 10 * 86_400_000) },
    });
    const { order, buyerUid } = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    const asked = await request(app)
      .post(`/api/tickets/${order.id}/refund`)
      .set(await as(buyerUid))
      .send({});
    expect(asked.status).toBe(200);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    // The event day comes while the request is still waiting: a kept screenshot does not work.
    await db.event.update({ where: { id: event.id }, data: { startDate: new Date() } });
    const scan = () =>
      request(app)
        .post("/api/checkins")
        .set(host)
        .send({ eventId: event.id, ticketCode: item.ticketCode });
    const waiting = async () => [
      (await request(app).get(`/api/checkins/lookup/${item.ticketCode}`).set(host)).body.ticket
        .refundWaiting,
      (
        await request(app).get(`/api/organizer/events/${event.id}/attendees`).set(host)
      ).body.attendees.find((a: { ticketCode: string }) => a.ticketCode === item.ticketCode)
        .refundWaiting,
    ];
    expect(await waiting()).toEqual([true, true]);
    const refused = await scan();
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatch(/refund was requested/i);
    expect(await db.checkIn.count({ where: { orderItemId: item.id } })).toBe(0);

    const review = (id: string, action: string) =>
      request(app).post(`/api/admin/refunds/${id}/${action}`).set(adminAuth);
    // A ticket that was used while its request waited, before scanning was stopped.
    await db.orderItem.update({ where: { id: item.id }, data: { status: "checked_in" } });
    const approve = await review(asked.body.refund.id, "approve");
    expect(approve.status).toBe(409);
    expect(approve.body.error).toMatch(/already used/);
    await db.orderItem.update({ where: { id: item.id }, data: { status: "valid" } });
    expect((await review(asked.body.refund.id, "reject")).status).toBe(200);
    // Rejected: the ticket works again.
    expect(await waiting()).toEqual([false, false]);
    expect((await scan()).status).toBe(201);

    const goodwill = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, reason: "Goodwill" });
    expect((await review(goodwill.body.refund.id, "approve")).status).toBe(200);
  });

  it("does not call a ticket valid when rejecting a refund for a cancelled event", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const { order, buyerUid } = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    const refund = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: order.orderNumber, reason: "Test" });
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled" } });
    await request(app).post(`/api/admin/refunds/${refund.body.refund.id}/reject`).set(adminAuth);
    const notice = await db.notification.findFirstOrThrow({
      where: { user: { authId: buyerUid }, title: "Refund request not approved" },
    });
    expect(notice.message).not.toMatch(/still valid/);
    expect(notice.messageLo).not.toContain("ຍັງໃຊ້ໄດ້");
  });

  it("does not invent a payment when a buyer asks to refund an unpaid order", async () => {
    const { event, general } = await hostedEvent();
    const buyerUid = `buyer-${randomUUID()}`;
    const { order, payment } = await paidOrder(event.id, general.id, buyerUid);
    await db.payment.update({ where: { id: payment.id }, data: { state: "pending" } });
    const res = await request(app)
      .post(`/api/tickets/${order.id}/refund`)
      .set(await as(buyerUid))
      .send({});
    expect(res.status).toBe(409);
    const payments = await db.payment.findMany({ where: { orderId: order.id } });
    expect(payments).toHaveLength(1);
    expect(payments[0].state).toBe("pending");
  });

  it("pages the refund list", async () => {
    const adminAuth = await admin();
    const first = await request(app).get("/api/admin/refunds?limit=1").set(adminAuth);
    expect(first.status).toBe(200);
    expect(first.body.refunds).toHaveLength(1);
    expect(first.body.nextCursor).toEqual(expect.any(String));
    expect(first.body.summary.pendingApproval).toEqual(expect.any(Number));
    const second = await request(app)
      .get(`/api/admin/refunds?limit=1&cursor=${first.body.nextCursor}`)
      .set(adminAuth);
    expect(second.body.refunds[0].id).not.toBe(first.body.refunds[0].id);
  });
});

describe("admin: payouts", () => {
  it("counts only verified payments, net of approved refunds", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const refunded = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    // A confirmed order whose payment never arrived must not be paid out.
    const unpaid = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await db.payment.update({ where: { id: unpaid.payment.id }, data: { state: "pending" } });

    const refund = await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: refunded.order.orderNumber, reason: "Customer request" });
    await request(app).post(`/api/admin/refunds/${refund.body.refund.id}/approve`).set(adminAuth);

    const list = await request(app).get("/api/admin/payouts").set(adminAuth);
    expect(list.status).toBe(200);
    const row = list.body.payouts.find((p: { eventId: string }) => p.eventId === event.id);
    // Two verified payments of 100,000; one fully refunded; the unpaid order ignored.
    expect(row.grossKip).toBe(100000);
    expect(row.pendingRefunds).toBe(0);
    // Who is being paid and what the money covers.
    expect(row.refundedKip).toBe(100000);
    expect(row.paidOrders).toBeGreaterThanOrEqual(1);
    expect(row.ticketsSold).toBeGreaterThanOrEqual(1);
    expect(row.organizer.owner).toEqual(
      expect.objectContaining({ email: expect.any(String), name: expect.any(String) }),
    );
    expect(row.paidBy).toBeNull();
  });

  /** Record a transfer to the organizer with its receipt. */
  const pay = (auth: Record<string, string>, eventId: string, expectedPayoutKip?: number) =>
    request(app)
      .post(`/api/admin/payouts/${eventId}/bill`)
      .set(auth)
      .send({ dataUrl: RECEIPT, expectedPayoutKip });
  const adminRows = async (auth: Record<string, string>, eventId: string) =>
    (await request(app).get("/api/admin/payouts").set(auth)).body.payouts.filter(
      (p: { eventId: string }) => p.eventId === eventId,
    );
  const adminRow = async (auth: Record<string, string>, eventId: string) =>
    (await adminRows(auth, eventId))[0];

  it("shows the organizer the same amount the admin pays", async () => {
    const adminAuth = await admin();
    const { event, general, host } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    // Confirmed without money, a refund PhaJay could not send yet, and a payment that came late.
    const unpaid = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await db.payment.update({ where: { id: unpaid.payment.id }, data: { state: "pending" } });
    const owed = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await db.order.update({ where: { id: owed.order.id }, data: { status: "refunded" } });
    await db.refund.create({
      data: { paymentId: owed.payment.id, amountKip: 100000, reason: "x", status: "failed" },
    });
    const late = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await db.order.update({ where: { id: late.order.id }, data: { status: "cancelled" } });

    expect((await adminRow(adminAuth, event.id)).grossKip).toBe(100000);
    const mine = await request(app).get("/api/organizer/payouts").set(host);
    expect(mine.body.payouts).toEqual([
      expect.objectContaining({ eventId: event.id, grossKip: 100000, payoutKip: 90000 }),
    ]);
  });

  it("does not record a payout whose amount changed", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 2);
    const stale = await pay(adminAuth, event.id, 90000);
    expect(stale.status).toBe(409);
    expect(stale.body.error).toContain("180,000");
    // A page loaded before the amount was required must reload, not pay.
    expect((await pay(adminAuth, event.id)).status).toBe(400);
    expect((await adminRow(adminAuth, event.id)).status).toBe("pending");
  });

  it("pays an event several times, each time only for the sales not paid yet", async () => {
    const adminAuth = await admin();
    const { event, general, host } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 2);
    const fee = (feePercent: number) =>
      request(app).patch(`/api/admin/payouts/${event.id}`).set(adminAuth).send({ feePercent });
    expect((await fee(5)).status).toBe(200);
    expect((await pay(adminAuth, event.id, 190000)).status).toBe(201);
    // Nothing is left, so the same transfer cannot be recorded twice.
    expect((await pay(adminAuth, event.id, 190000)).status).toBe(409);
    expect(await adminRows(adminAuth, event.id)).toHaveLength(1);

    // New sales wait for the next payout at the same fee; changing it leaves the first alone.
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    expect(await adminRow(adminAuth, event.id)).toMatchObject({
      payoutId: null,
      status: "pending",
      grossKip: 100000,
      feePercent: 5,
      alreadyPaidGrossKip: 200000,
    });
    expect((await fee(20)).status).toBe(200);
    expect((await pay(adminAuth, event.id, 80000)).status).toBe(201);

    const mine = (await request(app).get("/api/organizer/payouts").set(host)).body.payouts;
    expect(mine.map((p: { payoutKip: number }) => p.payoutKip)).toEqual([80000, 190000]);
    expect(mine.every((p: { status: string }) => p.status === "paid")).toBe(true);

    // The records stay, and a receipt can be replaced, after the event is cancelled.
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled" } });
    const [, first] = await adminRows(adminAuth, event.id);
    const replace = await request(app)
      .post(`/api/admin/payouts/${event.id}/bill`)
      .set(adminAuth)
      .send({ dataUrl: RECEIPT, payoutId: first.payoutId });
    expect(replace.status).toBe(201);
    expect(await adminRows(adminAuth, event.id)).toHaveLength(2);
  });

  it("needs a bank account, and remembers which one each payout went to", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const bank = (accountNumber: string | null) =>
      db.organizer.updateMany({
        where: { events: { some: { id: event.id } } },
        data: { accountNumber },
      });
    await bank(null);
    const refused = await pay(adminAuth, event.id, 90000);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatch(/bank account/);
    expect(await adminRow(adminAuth, event.id)).toMatchObject({ status: "pending", paidTo: null });

    await bank("111");
    expect((await pay(adminAuth, event.id, 90000)).status).toBe(201);
    await bank("222");
    expect(await adminRow(adminAuth, event.id)).toMatchObject({
      paidTo: { bankName: "BCEL Bank", accountNumber: "111", accountHolder: "HOST" },
      organizer: { accountNumber: "222" },
    });
  });

  it("records one payout when two admins confirm at the same time", async () => {
    const [one, two] = [await admin(), await admin()];
    const { event, general } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const results = await Promise.all([pay(one, event.id, 90000), pay(two, event.id, 90000)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await db.eventPayout.count({ where: { eventId: event.id } })).toBe(1);
  });

  it("takes a refund after a payout from the next one, never below zero", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    const first = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const second = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    expect((await pay(adminAuth, event.id, 180000)).status).toBe(201);
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);

    const refund = async (orderNumber: string) => {
      const created = await request(app)
        .post("/api/admin/refunds")
        .set(adminAuth)
        .send({ reference: orderNumber, reason: "x" });
      return request(app)
        .post(`/api/admin/refunds/${created.body.refund.id}/approve`)
        .set(adminAuth);
    };
    expect((await refund(first.order.orderNumber)).status).toBe(200);
    // The new sale is used up: nothing waits, and a second refund is not covered.
    expect((await adminRow(adminAuth, event.id)).status).toBe("paid");
    const uncovered = await refund(second.order.orderNumber);
    expect(uncovered.status).toBe(409);
    expect(uncovered.body.error).toMatch(/paid out/);
  });

  it("can refund a late payment after the organizer was paid", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const late = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await db.order.update({ where: { id: late.order.id }, data: { status: "cancelled" } });
    const refund = await db.refund.create({
      data: { paymentId: late.payment.id, amountKip: 100000, reason: "Late" },
    });
    expect((await pay(adminAuth, event.id, 90000)).status).toBe(201);
    const approve = await request(app)
      .post(`/api/admin/refunds/${refund.id}/approve`)
      .set(adminAuth);
    expect(approve.status).toBe(200);
  });

  it("tells the admin how many refund requests still block a payout", async () => {
    const adminAuth = await admin();
    const { event, general } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    const waiting = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await request(app)
      .post("/api/admin/refunds")
      .set(adminAuth)
      .send({ reference: waiting.order.orderNumber, reason: "Cannot attend" });

    const list = await request(app).get("/api/admin/payouts").set(adminAuth);
    const row = list.body.payouts.find((p: { eventId: string }) => p.eventId === event.id);
    expect(row.pendingRefunds).toBe(1);
  });
});

describe("admin: user and organizer management", () => {
  it("suspending an organizer keeps their organizer profile and hides their events", async () => {
    const adminAuth = await admin();
    const { event, general, hostUid } = await hostedEvent();
    const user = await db.user.findUniqueOrThrow({
      where: { authId: hostUid },
      include: { organizer: true },
    });
    await db.user.update({
      where: { id: user.id },
      data: { firstName: "Private", lastName: "Name" },
    });
    await db.organizer.update({ where: { userId: user.id }, data: { name: "Vientiane Live" } });

    const suspend = await request(app)
      .patch(`/api/admin/users/${user.id}`)
      .set(adminAuth)
      .send({ suspended: true });
    expect(suspend.status).toBe(200);
    expect((await db.organizer.findUniqueOrThrow({ where: { userId: user.id } })).name).toBe(
      "Vientiane Live",
    );

    const viewer = await as(`viewer-${randomUUID()}`);
    const list = await request(app).get("/api/events?limit=100").set(viewer);
    expect(list.body.events.map((e: { id: string }) => e.id)).not.toContain(event.id);
    expect((await request(app).get(`/api/events/${event.id}`).set(viewer)).status).toBe(404);
    // Admins can still open it.
    expect((await request(app).get(`/api/events/${event.id}`).set(adminAuth)).status).toBe(200);
    const buy = await request(app)
      .post("/api/tickets")
      .set(viewer)
      .send({ eventId: event.id, tierId: general.id, quantity: 1 });
    expect(buy.status).toBe(409);
  });

  it("organizer edits leave the account email alone and audit before/after values", async () => {
    const adminAuth = await admin();
    const { hostUid } = await hostedEvent();
    const user = await db.user.findUniqueOrThrow({
      where: { authId: hostUid },
      include: { organizer: true },
    });
    await db.organizer.update({
      where: { id: user.organizer!.id },
      data: { accountNumber: "111-111" },
    });
    const res = await request(app)
      .patch(`/api/admin/organizers/${user.organizer!.id}`)
      .set(adminAuth)
      .send({ contactEmail: "box-office@example.com", accountNumber: "999-999" });
    expect(res.status).toBe(200);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).email).toBe(user.email);

    const log = await db.auditLog.findFirstOrThrow({
      where: { action: "organizer.profile_updated", entityId: user.organizer!.id },
    });
    expect(log.metadata).toMatchObject({
      changes: {
        accountNumber: { from: "111-111", to: "999-999" },
        contactEmail: { to: "box-office@example.com" },
      },
    });
  });

  it("pages and filters the audit log", async () => {
    const adminAuth = await admin();
    const page = await request(app).get("/api/admin/audit-logs?limit=1").set(adminAuth);
    expect(page.status).toBe(200);
    expect(page.body.logs).toHaveLength(1);
    expect(page.body.nextCursor).toEqual(expect.any(String));
    const filtered = await request(app)
      .get("/api/admin/audit-logs?action=refund.&limit=200")
      .set(adminAuth);
    expect(filtered.body.logs.length).toBeGreaterThan(0);
    expect(
      filtered.body.logs.every((log: { action: string }) => log.action.startsWith("refund.")),
    ).toBe(true);
  });
});

describe("admin: blogs and site settings", () => {
  it("only lists published posts publicly", async () => {
    const adminAuth = await admin();
    const draft = await request(app).post("/api/admin/blogs").set(adminAuth).send({
      title: "Draft post",
      content: "Not ready",
      coverImage: "https://example.com/cover.jpg",
      isPublished: false,
    });
    expect(draft.status).toBe(201);
    const published = await request(app).post("/api/admin/blogs").set(adminAuth).send({
      title: "Live post",
      content: "Ready",
      coverImage: "https://example.com/cover.jpg",
    });
    expect(published.status).toBe(201);

    const ids = (body: { blogs: { id: string }[] }) => body.blogs.map((post) => post.id);
    const publicList = await request(app).get("/api/blogs");
    expect(ids(publicList.body)).toContain(published.body.blog.id);
    expect(ids(publicList.body)).not.toContain(draft.body.blog.id);
    const adminList = await request(app).get("/api/admin/blogs").set(adminAuth);
    expect(ids(adminList.body)).toEqual(
      expect.arrayContaining([published.body.blog.id, draft.body.blog.id]),
    );
    // The raw list is no longer reachable through generic site settings.
    expect((await request(app).get("/api/site-settings/blogs")).status).toBe(400);
  });

  it("does not lose posts when two admins create at the same time", async () => {
    const adminAuth = await admin();
    const before = (await request(app).get("/api/admin/blogs").set(adminAuth)).body.blogs.length;
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app)
          .post("/api/admin/blogs")
          .set(adminAuth)
          .send({ title: `Parallel ${i}`, content: "x", coverImage: "https://example.com/c.jpg" }),
      ),
    );
    expect(results.every((res) => res.status === 201)).toBe(true);
    const after = (await request(app).get("/api/admin/blogs").set(adminAuth)).body.blogs.length;
    expect(after).toBe(before + 5);
  });

  it("keeps the original publish date when a post is edited", async () => {
    const adminAuth = await admin();
    const created = await request(app).post("/api/admin/blogs").set(adminAuth).send({
      title: "Dated",
      content: "x",
      coverImage: "https://example.com/c.jpg",
    });
    const id = created.body.blog.id;
    const stored = await db.siteSetting.findUniqueOrThrow({ where: { id: "blogs" } });
    const items = (stored.data as { items: { id: string; publishedAt: string }[] }).items.map(
      (post) => (post.id === id ? { ...post, publishedAt: "2026-01-01" } : post),
    );
    await db.siteSetting.update({ where: { id: "blogs" }, data: { data: { items } } });
    const edited = await request(app)
      .put(`/api/admin/blogs/${id}`)
      .set(adminAuth)
      .send({ title: "Dated (edited)", content: "y", coverImage: "https://example.com/c.jpg" });
    expect(edited.status).toBe(200);
    expect(edited.body.blog.publishedAt).toBe("2026-01-01");
  });

  it("lets anonymous visitors cache public reads briefly, never signed-in ones", async () => {
    const adminAuth = await admin();
    await request(app)
      .put("/api/admin/site-settings/contact_us")
      .set(adminAuth)
      .send({ data: { phone: "020 3333 3333" } });

    const settings = await request(app).get("/api/site-settings/contact_us");
    expect(settings.status).toBe(200);
    expect(settings.headers["cache-control"]).toBe(
      "public, max-age=300, stale-while-revalidate=300",
    );
    expect(settings.headers.vary).toContain("Authorization");
    const events = await request(app).get("/api/events");
    expect(events.headers["cache-control"]).toBe("public, max-age=30, stale-while-revalidate=30");

    const signedIn = await request(app).get("/api/site-settings/contact_us").set(adminAuth);
    expect(signedIn.headers["cache-control"]).toBe("private, no-store");
    const adminList = await request(app).get("/api/admin/blogs").set(adminAuth);
    expect(adminList.headers["cache-control"]).toBe("private, no-store");
    expect((await request(app).get("/api/admin/blogs")).headers["cache-control"]).toBe(
      "private, no-store",
    );
  });

  it("keeps serving a setting with an embedded image when it cannot be moved to storage", async () => {
    // Tests have no Storage credentials, so the one-time move fails and must not break reads.
    const data = { slides: [{ id: "s1", imageUrl: "data:image/png;base64,iVBORw0KGgo=" }] };
    await db.siteSetting.upsert({
      where: { id: "home_hero" },
      create: { id: "home_hero", data },
      update: { data },
    });
    const response = await request(app).get("/api/site-settings/home_hero");
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(data);
  });

  describe("the login page picture", () => {
    const url = "/api/admin/site-settings/login_picture";
    const picture = {
      imageUrl: "https://example.com/login.jpg",
      showText: true,
      text_en: "  Happy Pi Mai  ",
      text_lo: "ສະບາຍດີປີໃໝ່",
    };

    it("is saved by an admin and readable by visitors who are not signed in", async () => {
      const saved = await request(app)
        .put(url)
        .set(await admin())
        .send({ data: picture });
      expect(saved.status).toBe(200);
      const visitor = await request(app).get("/api/site-settings/login_picture");
      expect(visitor.status).toBe(200);
      expect(visitor.body.data).toEqual({ ...picture, text_en: "Happy Pi Mai" });
    });

    it("can be removed again", async () => {
      const saved = await request(app)
        .put(url)
        .set(await admin())
        .send({ data: { ...picture, imageUrl: "" } });
      expect(saved.status).toBe(200);
      const visitor = await request(app).get("/api/site-settings/login_picture");
      expect(visitor.body.data.imageUrl).toBe("");
    });

    it("cannot be changed by visitors, guests or organizers", async () => {
      expect((await request(app).put(url).send({ data: picture })).status).toBe(401);
      for (const role of ["user", "organizer"] as const) {
        const uid = `${role}-${randomUUID()}`;
        await db.user.create({ data: { authId: uid, email: `${uid}@test.local`, role } });
        const response = await request(app)
          .put(url)
          .set(await as(uid))
          .send({ data: picture });
        expect(response.status).toBe(403);
      }
    });

    it("refuses anything but a picture and short text", async () => {
      const adminAuth = await admin();
      for (const wrong of [
        { ...picture, imageUrl: "javascript:alert(1)" },
        { ...picture, imageUrl: "http://example.com/login.jpg" },
        { ...picture, imageUrl: "data:image/svg+xml;base64,PHN2Zz4=" },
        { ...picture, text_lo: "x".repeat(91) },
        { ...picture, extra: "field" },
        { imageUrl: picture.imageUrl },
      ]) {
        const response = await request(app).put(url).set(adminAuth).send({ data: wrong });
        expect(response.status).toBe(400);
      }
    });
  });

  it("records which site-setting keys changed", async () => {
    const adminAuth = await admin();
    await request(app)
      .put("/api/admin/site-settings/contact_us")
      .set(adminAuth)
      .send({ data: { phone: "020 1111 1111", email: "hi@pasopkan.la" } });
    await request(app)
      .put("/api/admin/site-settings/contact_us")
      .set(adminAuth)
      .send({ data: { phone: "020 2222 2222", email: "hi@pasopkan.la" } });
    const log = await db.auditLog.findFirstOrThrow({
      where: { action: "site_settings.updated", entityId: "contact_us" },
      orderBy: { createdAt: "desc" },
    });
    expect(log.metadata).toEqual({
      changedKeys: ["phone"],
      previous: { phone: "020 1111 1111" },
    });
  });
});

describe("admin: scheduled broadcasts", () => {
  it("delivers now, or holds the notification until the scheduled time", async () => {
    const adminAuth = await admin();
    const recipientUid = `recipient-${randomUUID()}`;
    const recipient = await as(recipientUid);
    await db.user.create({ data: { authId: recipientUid } });

    const later = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
    const scheduled = await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "Later", message: "Scheduled", scheduledAt: later });
    expect(scheduled.status).toBe(201);
    expect(scheduled.body.broadcast.scheduledAt).toBe(later);
    const now = await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "Now", message: "Immediate" });
    expect(now.status).toBe(201);

    const inbox = await request(app).get("/api/notifications").set(recipient);
    const titles = inbox.body.notifications.map((n: { title: string }) => n.title);
    expect(titles).toContain("Now");
    expect(titles).not.toContain("Later");

    const noZone = await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "Bad", message: "x", scheduledAt: "2026-12-01T10:00" });
    expect(noZone.status).toBe(400);
  });

  it("stores English and Lao separately, and fills a missing language from the other", async () => {
    const adminAuth = await admin();
    const uid = `bilingual-${randomUUID()}`;
    const user = await db.user.create({ data: { authId: uid } });
    const both = await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "Hello", titleLo: "ສະບາຍດີ", message: "New events", messageLo: "ກິດຈະກຳໃໝ່" });
    expect(both.status).toBe(201);
    const laoOnly = await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ titleLo: "ແຈ້ງການ", messageLo: "ຂໍ້ຄວາມ" });
    expect(laoOnly.status).toBe(201);
    const empty = await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "No message" });
    expect(empty.status).toBe(400);

    const rows = await db.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
    });
    expect(rows.map((n) => [n.title, n.titleLo, n.message, n.messageLo])).toEqual([
      ["Hello", "ສະບາຍດີ", "New events", "ກິດຈະກຳໃໝ່"],
      ["ແຈ້ງການ", "ແຈ້ງການ", "ຂໍ້ຄວາມ", "ຂໍ້ຄວາມ"],
    ]);
  });

  it("skips users who turned off system updates, unless the broadcast is urgent", async () => {
    const adminAuth = await admin();
    const optedOutUid = `quiet-${randomUUID()}`;
    const optedOut = await db.user.create({ data: { authId: optedOutUid } });
    await db.notificationPreference.create({
      data: { userId: optedOut.id, systemUpdatesEnabled: false },
    });

    await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "New events", message: "Come see" });
    await request(app)
      .post("/api/admin/notifications/broadcast")
      .set(adminAuth)
      .send({ title: "Service outage", message: "Down tonight", category: "urgent" });

    const titles = (await db.notification.findMany({ where: { userId: optedOut.id } })).map(
      (n) => n.title,
    );
    expect(titles).toEqual(["Service outage"]);
  });
});

describe("organizer analytics", () => {
  const load = async (host: Record<string, string>, id: string) => {
    const res = await request(app).get("/api/organizer/analytics").set(host);
    expect(res.status).toBe(200);
    return res.body.events.find((e: { id: string }) => e.id === id);
  };

  it("counts only money received, and shares coupon discounts between ticket types", async () => {
    const { event, general, host } = await hostedEvent();
    const { order, payment, buyerUid } = await paidOrder(
      event.id,
      general.id,
      `buyer-${randomUUID()}`,
    );
    await db.payment.update({ where: { id: payment.id }, data: { amountKip: 150000 } });
    await db.user.update({
      where: { authId: buyerUid },
      data: { gender: "female", dateOfBirth: new Date("2015-01-01") },
    });
    // Confirmed, but the money was never verified.
    const unverified = await paidOrder(event.id, general.id, `buyer-${randomUUID()}`, 1);
    await db.payment.update({
      where: { id: unverified.payment.id },
      data: { verifiedAt: null },
    });
    const walkin = await request(app)
      .post(`/api/organizer/events/${event.id}/walkin`)
      .set(host)
      .send({
        attendeeName: "Door guest",
        quantity: 1,
        tierId: general.id,
        selectedDate: "2026-12-23",
        markCheckedIn: true,
      });
    expect(walkin.status).toBe(201);

    const row = await load(host, event.id);
    expect(order.totalKip).toBe(200000);
    expect(row).toMatchObject({
      grossRevenue: 150000,
      netPayout: 135000,
      ticketsSold: 4,
      paidTickets: 2,
      checkInCount: 1,
      totalCapacity: null, // the "Free" type is unlimited
    });
    const tier = row.tierBreakdown.find((t: { id: string }) => t.id === general.id);
    expect(tier).toMatchObject({ sold: 4, revenue: 150000, available: 5, fillRate: 80 });
    // The walk-in is not counted as the organizer buying a ticket.
    expect(row.demographics.gender).toEqual({ male: 0, female: 2, unspecified: 1 });
    expect(row.demographics.ageGroups[0]).toMatchObject({ age: "Under 18", female: 2 });
  });

  it("keeps the fee of payouts already made", async () => {
    const { event, general, host } = await hostedEvent();
    await paidOrder(event.id, general.id, `buyer-${randomUUID()}`);
    await db.eventPayout.create({
      data: {
        eventId: event.id,
        status: "paid",
        feePercent: 20,
        grossKip: 100000,
        feeKip: 20000,
        payoutKip: 80000,
        paidAt: new Date(Date.now() - 1000),
      },
    });
    await db.eventPayout.create({ data: { eventId: event.id, status: "pending", feePercent: 5 } });
    expect(await load(host, event.id)).toMatchObject({ grossRevenue: 200000, netPayout: 175000 });
  });
});
