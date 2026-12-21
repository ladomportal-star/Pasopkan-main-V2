import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { env } from "../src/config/env.ts";
import { paymentService } from "../src/services/payment.service.ts";
import type { PaymentProvider } from "../src/services/payment-provider.ts";
import {
  normalizeWhatsAppPhone,
  processWhatsAppOutbox,
  queueDailyWhatsAppSummaries,
  setWhatsAppSenderForTests,
  WhatsAppSendError,
  type WhatsAppTemplateMessage,
} from "../src/services/whatsapp.service.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { soon } from "./helpers/dates.ts";
const BOOK_DAY = soon(1);

const app = createApp();

// Payments: trust the webhook body as already verified (signatures are tested elsewhere).
const fakeProvider: PaymentProvider = {
  id: "phajay",
  verifyWebhook: async ({ rawBody }) => JSON.parse(rawBody.toString("utf8")),
  createCheckout: async () => ({ transactionId: null, checkoutUrl: null }),
  checkTransaction: async (transactionId) => ({ outcome: "pending", transactionId }),
  refund: async () => ({ refundId: "R", status: "processing" }),
  checkRefund: async () => ({ status: "processing" }),
};
const providerSlot = paymentService as unknown as { provider: PaymentProvider | null };
const paymentEnv = env.payment as { provider: string };

// WhatsApp: record what would be sent; `failWith` makes the next sends fail.
let sent: WhatsAppTemplateMessage[] = [];
let failWith: Error | null = null;
const enableWhatsApp = () =>
  setWhatsAppSenderForTests(async (message) => {
    if (failWith) throw failWith;
    sent.push(message);
    return { id: `wamid.${sent.length}` };
  });

const savePrefs = async (uid: string, whatsapp: Record<string, unknown>) =>
  request(app)
    .put("/api/notification-preferences")
    .set(await as(uid))
    .send({
      pushEnabled: true,
      emailEnabled: true,
      systemUpdatesEnabled: true,
      eventStatusEnabled: true,
      refundsEnabled: true,
      payoutsEnabled: true,
      ...whatsapp,
    });

/** An organizer with one published event, and a buyer's paid 2-ticket order for it. */
async function hostWithEvent(host: string) {
  return createEvent(app, await as(host), {
    title: "That Luang Concert",
    tiers: [{ name: "General", priceKip: 100000, quantityTotal: 10 }],
  });
}
/** An organizer's booking event, bookable tomorrow at 14:00. */
async function hostWithBookingEvent(host: string) {
  const event = await hostWithEvent(host);
  await db.event.update({ where: { id: event.id }, data: { dateType: "booking" } });
  await db.eventDate.create({
    data: { eventId: event.id, date: new Date(`${BOOK_DAY}T00:00:00Z`), timeSlots: ["14:00"] },
  });
  return event;
}
const bookedSlot = { selectedDate: BOOK_DAY, selectedTime: "14:00" };

async function paidOrder(
  eventId: string,
  tierId: string,
  buyer: string,
  extra: Record<string, unknown> = {},
) {
  const res = await request(app)
    .post("/api/tickets")
    .set(await as(buyer))
    .send({ eventId, tierId, quantity: 2, ...extra });
  expect(res.status).toBe(200);
  const order = res.body.order as { id: string; orderNumber: string };
  const result = await paymentService.recordWebhook(
    Buffer.from(
      JSON.stringify({
        transactionId: `TX-${order.orderNumber}`,
        merchantReference: order.orderNumber,
        amountKip: 200000,
        currency: "LAK",
        outcome: "paid",
      }),
    ),
    {},
  );
  expect(result.isPaid).toBe(true);
  return order;
}
const userIdOf = async (authId: string) =>
  (await db.user.findUniqueOrThrow({ where: { authId }, select: { id: true } })).id;

beforeEach(() => {
  providerSlot.provider = fakeProvider;
  paymentEnv.provider = "phajay";
  sent = [];
  failWith = null;
});
afterEach(() => {
  setWhatsAppSenderForTests();
  providerSlot.provider = null;
  paymentEnv.provider = "";
});

describe("WhatsApp phone numbers", () => {
  it("accepts Lao mobiles in local form and international numbers with +", () => {
    expect(normalizeWhatsAppPhone("020 5555 1234")).toBe("+8562055551234");
    expect(normalizeWhatsAppPhone("2055551234")).toBe("+8562055551234");
    expect(normalizeWhatsAppPhone("+66 81-234-5678")).toBe("+66812345678");
    expect(normalizeWhatsAppPhone("0812345678")).toBeNull();
    expect(normalizeWhatsAppPhone("hello")).toBeNull();
  });
});

describe("WhatsApp settings", () => {
  it("is hidden and cannot be switched on while the server has no WhatsApp credentials", async () => {
    await hostWithEvent("wa-nocreds");
    const res = await request(app)
      .get("/api/notification-preferences")
      .set(await as("wa-nocreds"));
    expect(res.status).toBe(200);
    expect(res.body.preferences).toMatchObject({ whatsappMode: "off", whatsappAvailable: false });
    const save = await savePrefs("wa-nocreds", {
      whatsappMode: "instant",
      whatsappPhone: "02055551234",
    });
    expect(save.status).toBe(503);
  });

  it("lets an organizer turn alerts on with a valid number, recording consent", async () => {
    enableWhatsApp();
    await hostWithEvent("wa-settings");
    const bad = await savePrefs("wa-settings", { whatsappMode: "instant", whatsappPhone: "12" });
    expect(bad.status).toBe(422);

    const on = await savePrefs("wa-settings", {
      whatsappMode: "daily",
      whatsappPhone: "020 5555 1234",
      whatsappLanguage: "en",
    });
    expect(on.status).toBe(200);
    expect(on.body.preferences).toMatchObject({
      whatsappMode: "daily",
      whatsappPhone: "+8562055551234",
      whatsappLanguage: "en",
      whatsappAvailable: true,
    });
    const consentAt = on.body.preferences.whatsappOptInAt;
    expect(consentAt).toBeTruthy();

    // An older client that does not send the WhatsApp fields leaves them untouched.
    const old = await savePrefs("wa-settings", {});
    expect(old.body.preferences).toMatchObject({
      whatsappMode: "daily",
      whatsappOptInAt: consentAt,
    });

    // Switching off withdraws consent but keeps the number for next time.
    const off = await savePrefs("wa-settings", { whatsappMode: "off" });
    expect(off.body.preferences).toMatchObject({
      whatsappMode: "off",
      whatsappOptInAt: null,
      whatsappPhone: "+8562055551234",
    });
  });

  it("is only for organizers", async () => {
    enableWhatsApp();
    await db.user.create({ data: { authId: "wa-buyer-only" } });
    const res = await savePrefs("wa-buyer-only", {
      whatsappMode: "instant",
      whatsappPhone: "02055551234",
    });
    expect(res.status).toBe(403);
    const get = await request(app)
      .get("/api/notification-preferences")
      .set(await as("wa-buyer-only"));
    expect(get.body.preferences.whatsappAvailable).toBe(false);
  });
});

describe("WhatsApp alert for each paid order", () => {
  it("queues one alert per paid order and sends it exactly once", async () => {
    enableWhatsApp();
    const event = await hostWithEvent("wa-instant");
    expect(
      (await savePrefs("wa-instant", { whatsappMode: "instant", whatsappPhone: "02055551234" }))
        .status,
    ).toBe(200);

    const order = await paidOrder(event.id, event.tiers[0].id, "wa-instant-buyer");
    // A replayed "paid" webhook must not queue a second alert.
    await paymentService.recordWebhook(
      Buffer.from(
        JSON.stringify({
          transactionId: `TX-${order.orderNumber}`,
          merchantReference: order.orderNumber,
          amountKip: 200000,
          currency: "LAK",
          outcome: "paid",
        }),
      ),
      {},
    );
    const queued = await db.whatsAppMessage.findMany({ where: { dedupeKey: `order:${order.id}` } });
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      kind: "order",
      status: "pending",
      toPhone: "+8562055551234",
    });

    expect(await processWhatsAppOutbox()).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual([
      {
        to: "+8562055551234",
        template: env.whatsapp.orderTemplate,
        language: "lo",
        params: ["2", "That Luang Concert", order.orderNumber, "200,000 ກີບ"],
      },
    ]);
    const row = await db.whatsAppMessage.findUniqueOrThrow({ where: { id: queued[0].id } });
    expect(row).toMatchObject({ status: "sent", providerMessageId: "wamid.1", attempts: 1 });

    expect(await processWhatsAppOutbox()).toEqual({ sent: 0, failed: 0 });
    expect(sent).toHaveLength(1);
  });

  it("sends nothing to organizers who chose the daily summary or no WhatsApp", async () => {
    enableWhatsApp();
    const daily = await hostWithEvent("wa-daily-only");
    await savePrefs("wa-daily-only", { whatsappMode: "daily", whatsappPhone: "02055551235" });
    const off = await hostWithEvent("wa-off");
    const a = await paidOrder(daily.id, daily.tiers[0].id, "wa-daily-only-buyer");
    const b = await paidOrder(off.id, off.tiers[0].id, "wa-off-buyer");
    expect(
      await db.whatsAppMessage.count({
        where: { dedupeKey: { in: [`order:${a.id}`, `order:${b.id}`] } },
      }),
    ).toBe(0);
  });

  it("confirms the payment even when WhatsApp fails, and retries then gives up", async () => {
    enableWhatsApp();
    const event = await hostWithEvent("wa-retry");
    await savePrefs("wa-retry", { whatsappMode: "instant", whatsappPhone: "02055551236" });
    const order = await paidOrder(event.id, event.tiers[0].id, "wa-retry-buyer");
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(
      "confirmed",
    );

    const key = { dedupeKey: `order:${order.id}` };
    failWith = new WhatsAppSendError("WhatsApp API unreachable", false);
    await processWhatsAppOutbox();
    expect(await db.whatsAppMessage.findUniqueOrThrow({ where: key })).toMatchObject({
      status: "pending",
      attempts: 1,
    });
    await processWhatsAppOutbox();
    await processWhatsAppOutbox();
    expect(await db.whatsAppMessage.findUniqueOrThrow({ where: key })).toMatchObject({
      status: "failed",
      attempts: 3,
      lastError: "WhatsApp API unreachable",
    });
    failWith = null;
    await processWhatsAppOutbox();
    expect(sent).toHaveLength(0);
  });

  it("does not retry an error that cannot succeed (e.g. not a WhatsApp number)", async () => {
    enableWhatsApp();
    const event = await hostWithEvent("wa-permanent");
    await savePrefs("wa-permanent", { whatsappMode: "instant", whatsappPhone: "02055551237" });
    const order = await paidOrder(event.id, event.tiers[0].id, "wa-permanent-buyer");
    failWith = new WhatsAppSendError("WhatsApp API: recipient is not a WhatsApp user", true);
    expect(await processWhatsAppOutbox()).toMatchObject({ failed: 1 });
    expect(
      await db.whatsAppMessage.findUniqueOrThrow({ where: { dedupeKey: `order:${order.id}` } }),
    ).toMatchObject({ status: "failed", attempts: 1 });
  });
});

describe("WhatsApp alert for booking events", () => {
  it("alerts at once for a booking even when the organizer chose the daily summary", async () => {
    enableWhatsApp();
    const event = await hostWithBookingEvent("wa-booking");
    await savePrefs("wa-booking", {
      whatsappMode: "daily",
      whatsappPhone: "02055551240",
      whatsappLanguage: "en",
    });
    const order = await paidOrder(event.id, event.tiers[0].id, "wa-booking-buyer", bookedSlot);

    expect(await processWhatsAppOutbox()).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual([
      {
        to: "+8562055551240",
        template: env.whatsapp.bookingTemplate,
        language: "en",
        params: [
          "2",
          "That Luang Concert",
          `${BOOK_DAY.slice(8, 10)}/${BOOK_DAY.slice(5, 7)}/${BOOK_DAY.slice(0, 4)} 14:00`,
          order.orderNumber,
          "200,000 LAK",
        ],
      },
    ]);
    expect(
      await db.whatsAppMessage.findUniqueOrThrow({ where: { dedupeKey: `order:${order.id}` } }),
    ).toMatchObject({ kind: "booking", status: "sent" });
  });

  it("also uses the booking alert for organizers on every paid order, and none when off", async () => {
    enableWhatsApp();
    const instant = await hostWithBookingEvent("wa-booking-instant");
    await savePrefs("wa-booking-instant", {
      whatsappMode: "instant",
      whatsappPhone: "02055551241",
    });
    const off = await hostWithBookingEvent("wa-booking-off");
    const a = await paidOrder(instant.id, instant.tiers[0].id, "wa-bi-buyer", bookedSlot);
    const b = await paidOrder(off.id, off.tiers[0].id, "wa-bo-buyer", bookedSlot);
    expect(
      await db.whatsAppMessage.findUniqueOrThrow({ where: { dedupeKey: `order:${a.id}` } }),
    ).toMatchObject({ kind: "booking", template: env.whatsapp.bookingTemplate });
    expect(await db.whatsAppMessage.count({ where: { dedupeKey: `order:${b.id}` } })).toBe(0);
  });
});

describe("WhatsApp daily summary", () => {
  // Summaries go out at 16:00 Laos time (UTC+7) and cover the 24 hours before it.
  // 15 Dec 2026, 16:30 in Laos is 09:30 UTC.
  const afternoon = new Date("2026-12-15T09:30:00Z");
  const yesterdayEvening = new Date("2026-12-14T13:00:00Z"); // 20:00 on 14 Dec in Laos
  const thisMorning = new Date("2026-12-15T03:00:00Z"); // 10:00 on 15 Dec in Laos
  const beforeWindow = new Date("2026-12-14T08:00:00Z"); // 15:00 on 14 Dec in Laos
  const afterWindow = new Date("2026-12-15T09:10:00Z"); // 16:10 on 15 Dec in Laos

  it("sends the last 24 hours of paid orders once, at the configured hour", async () => {
    expect(env.whatsapp.dailyHour).toBe(16);
    enableWhatsApp();
    const event = await hostWithEvent("wa-digest");
    await savePrefs("wa-digest", {
      whatsappMode: "daily",
      whatsappPhone: "+66 81 234 5678",
      whatsappLanguage: "en",
    });
    const a = await paidOrder(event.id, event.tiers[0].id, "wa-digest-b1");
    const b = await paidOrder(event.id, event.tiers[0].id, "wa-digest-b2");
    const early = await paidOrder(event.id, event.tiers[0].id, "wa-digest-b3");
    const late = await paidOrder(event.id, event.tiers[0].id, "wa-digest-b5");
    // Bookings were already alerted one by one, so the summary leaves them out.
    const booking = await hostWithBookingEvent("wa-digest");
    const booked = await paidOrder(booking.id, booking.tiers[0].id, "wa-digest-b4", bookedSlot);
    await db.order.updateMany({
      where: { id: { in: [a.id, booked.id] } },
      data: { paidAt: yesterdayEvening },
    });
    await db.order.update({ where: { id: b.id }, data: { paidAt: thisMorning } });
    // Already in yesterday's summary / belongs to tomorrow's.
    await db.order.update({ where: { id: early.id }, data: { paidAt: beforeWindow } });
    await db.order.update({ where: { id: late.id }, data: { paidAt: afterWindow } });
    const userId = await userIdOf("wa-digest");

    // 15:30 in Laos: before the summary hour.
    expect(await queueDailyWhatsAppSummaries(new Date("2026-12-15T08:30:00Z"))).toBe(0);

    await queueDailyWhatsAppSummaries(afternoon);
    const queued = await db.whatsAppMessage.findUniqueOrThrow({
      where: { dedupeKey: `daily:${userId}:2026-12-15` },
    });
    expect(queued).toMatchObject({
      kind: "daily_summary",
      template: env.whatsapp.dailyTemplate,
      language: "en",
      toPhone: "+66812345678",
      params: ["14/12 16:00 - 15/12 16:00", "2", "4", "400,000 LAK"],
    });

    // Later the same day: already done.
    await queueDailyWhatsAppSummaries(new Date("2026-12-15T15:00:00Z"));
    expect(await db.whatsAppMessage.count({ where: { userId, kind: "daily_summary" } })).toBe(1);
  });

  it("sends nothing on a day without sales", async () => {
    enableWhatsApp();
    await hostWithEvent("wa-quiet");
    await savePrefs("wa-quiet", { whatsappMode: "daily", whatsappPhone: "02055551238" });
    const userId = await userIdOf("wa-quiet");
    await queueDailyWhatsAppSummaries(afternoon);
    expect(await db.whatsAppMessage.count({ where: { userId } })).toBe(0);
    const pref = await db.notificationPreference.findUniqueOrThrow({ where: { userId } });
    expect(pref.whatsappDigestSentFor).toBe("2026-12-15");
  });
});

describe("WhatsApp alerts to several numbers", () => {
  it("saves up to 5 numbers, main number first, and asks for consent again only for new ones", async () => {
    enableWhatsApp();
    await hostWithEvent("wa-multi");
    const tooMany = await savePrefs("wa-multi", {
      whatsappMode: "daily",
      whatsappPhones: [
        "02055551231",
        "02055551232",
        "02055551233",
        "02055551234",
        "02055551235",
        "02055551236",
      ],
    });
    expect(tooMany.status).toBe(400);
    const invalid = await savePrefs("wa-multi", {
      whatsappMode: "daily",
      whatsappPhones: ["02055551231", "12"],
    });
    expect(invalid.status).toBe(422);
    expect(invalid.body.message ?? invalid.body.error ?? "").toContain("12");

    const on = await savePrefs("wa-multi", {
      whatsappMode: "daily",
      // Blank entries and repeats are dropped.
      whatsappPhones: ["020 5555 1231", "", "+66 81 234 5678", "02055551231"],
    });
    expect(on.status).toBe(200);
    expect(on.body.preferences).toMatchObject({
      whatsappPhone: "+8562055551231",
      whatsappPhones: ["+8562055551231", "+66812345678"],
    });
    expect(on.body.preferences).not.toHaveProperty("whatsappExtraPhones");
    const consentAt = on.body.preferences.whatsappOptInAt;

    // Removing a number keeps the earlier agreement.
    const fewer = await savePrefs("wa-multi", {
      whatsappMode: "instant",
      whatsappPhones: ["02055551231"],
    });
    expect(fewer.body.preferences).toMatchObject({
      whatsappMode: "instant",
      whatsappPhones: ["+8562055551231"],
      whatsappOptInAt: consentAt,
    });

    // Adding one records a new agreement.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const more = await savePrefs("wa-multi", {
      whatsappMode: "instant",
      whatsappPhones: ["02055551231", "02055551239"],
    });
    expect(more.body.preferences.whatsappPhones).toEqual(["+8562055551231", "+8562055551239"]);
    expect(more.body.preferences.whatsappOptInAt).not.toBe(consentAt);

    // An older client sending one number changes the main number and keeps the others.
    const legacy = await savePrefs("wa-multi", {
      whatsappMode: "instant",
      whatsappPhone: "02055551230",
    });
    expect(legacy.body.preferences.whatsappPhones).toEqual(["+8562055551230", "+8562055551239"]);
  });

  it("sends each order, booking and daily summary to every number once", async () => {
    enableWhatsApp();
    const event = await hostWithEvent("wa-fan");
    const booking = await hostWithBookingEvent("wa-fan");
    await savePrefs("wa-fan", {
      whatsappMode: "daily",
      whatsappPhones: ["02055551241", "02055551242", "02055551243"],
    });
    const userId = await userIdOf("wa-fan");
    const phones = ["+8562055551241", "+8562055551242", "+8562055551243"];

    const booked = await paidOrder(booking.id, booking.tiers[0].id, "wa-fan-b1", bookedSlot);
    const bookingAlerts = await db.whatsAppMessage.findMany({
      where: { dedupeKey: { startsWith: `order:${booked.id}` } },
      orderBy: { toPhone: "asc" },
    });
    expect(bookingAlerts.map((m) => m.toPhone)).toEqual(phones);
    expect(bookingAlerts.map((m) => m.dedupeKey).sort()).toEqual(
      [
        `order:${booked.id}`,
        `order:${booked.id}:${phones[1]}`,
        `order:${booked.id}:${phones[2]}`,
      ].sort(),
    );
    expect(new Set(bookingAlerts.map((m) => JSON.stringify(m.params))).size).toBe(1);

    // Standard events wait for the summary; it goes to every number too.
    const sale = await paidOrder(event.id, event.tiers[0].id, "wa-fan-b2");
    expect(
      await db.whatsAppMessage.count({ where: { dedupeKey: { startsWith: `order:${sale.id}` } } }),
    ).toBe(0);
    await db.order.update({
      where: { id: sale.id },
      data: { paidAt: new Date("2026-12-15T03:00:00Z") },
    });
    await queueDailyWhatsAppSummaries(new Date("2026-12-15T09:30:00Z"));
    await queueDailyWhatsAppSummaries(new Date("2026-12-15T10:30:00Z"));
    const summaries = await db.whatsAppMessage.findMany({
      where: { userId, kind: "daily_summary" },
      orderBy: { toPhone: "asc" },
    });
    expect(summaries.map((m) => m.toPhone)).toEqual(phones);
  });
});
