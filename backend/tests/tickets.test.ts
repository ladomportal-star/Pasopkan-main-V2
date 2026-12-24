import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { newOrderNumber, releaseExpiredOrders } from "../src/services/ticket.service.ts";
import { as } from "./helpers/auth.ts";
import { soon } from "./helpers/dates.ts";
import { createEvent } from "./helpers/seed.ts";

const app = createApp();
const buy = async (buyer: string, body: Record<string, unknown>) =>
  request(app)
    .post("/api/tickets")
    .set(await as(buyer))
    .send(body);

describe("tickets", () => {
  it("requires sign-in and a valid body", async () => {
    expect((await request(app).post("/api/tickets").send({})).status).toBe(401);
    const res = await buy("b1", { eventId: "x" });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty("quantity");
  });

  it("404s for an event that does not exist (no phantom orders)", async () => {
    expect((await buy("b1", { eventId: "nope", tierId: "General", quantity: 1 })).status).toBe(404);
  });

  it("409s when the event is not on sale", async () => {
    const draft = await createEvent(app, await as("org"), { status: "draft" });
    expect(
      (await buy("b1", { eventId: draft.id, tierId: draft.tiers[0].id, quantity: 1 })).status,
    ).toBe(409);
  });

  it("takes the price from the database, never from the client", async () => {
    const event = await createEvent(app, await as("org"));
    const general = event.tiers.find((t) => t.name === "General")!;
    const res = await buy("b2", {
      eventId: event.id,
      tierId: general.id,
      quantity: 3,
      price: 1,
      eventTitle: "lies",
    });
    expect(res.status).toBe(200);
    expect(res.body.order.totalKip).toBe(300000);
    expect(res.body.order.eventTitle).toBe("That Luang Festival");
    expect(res.body.items).toHaveLength(3);
    expect(res.body.items[0].ticketCode).toMatch(/^PSK-\d{8}-1$/);
    expect(res.body.order.orderNumber).toMatch(/^PSK\d{8}$/);
    expect(res.body.items.every((i: { unitPriceKip: number }) => i.unitPriceKip === 100000)).toBe(
      true,
    );
  });

  it("never gives a new order a number that is already used", async () => {
    const event = await createEvent(app, await as("org"));
    const general = event.tiers.find((t) => t.name === "General")!;
    const res = await buy("b2", { eventId: event.id, tierId: general.id, quantity: 1 });
    const used = Number(res.body.order.orderNumber.slice(3));
    const draws = [used, used, 10000000];
    expect(await newOrderNumber(db, () => draws.shift()!)).toBe("PSK10000000");
    await expect(newOrderNumber(db, () => used)).rejects.toMatchObject({ status: 503 });
  });

  it("leaves a paid order pending until the gateway confirms; free orders are confirmed at once", async () => {
    const event = await createEvent(app, await as("org"));
    const paid = await buy("b3", {
      eventId: event.id,
      tierId: event.tiers.find((t) => t.name === "General")!.id,
      quantity: 1,
    });
    expect(paid.body.order.status).toBe("pending");
    const free = await buy("b3", {
      eventId: event.id,
      tierId: event.tiers.find((t) => t.name === "Free")!.id,
      quantity: 2,
    });
    expect(free.body.order.status).toBe("confirmed");
    expect(free.body.order.totalKip).toBe(0);
  });

  it("rejects a paid tier requested as free before reserving stock", async () => {
    const event = await createEvent(app, await as("org"));
    const paidTier = event.tiers.find((t) => t.name === "General")!;
    const result = await buy("free-only-buyer", {
      eventId: event.id,
      tierId: paidTier.id,
      quantity: 1,
      freeOnly: true,
    });
    expect(result.status).toBe(409);
    expect(await db.order.count({ where: { eventId: event.id } })).toBe(0);
    const tier = await db.ticketTier.findUniqueOrThrow({ where: { id: paidTier.id } });
    expect(tier.quantitySold).toBe(0);
  });

  it("enforces stock atomically: the last ticket cannot be sold twice", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [{ name: "Scarce", priceKip: 50000, quantityTotal: 2 }],
    });
    const tier = event.tiers[0].id;
    const results = await Promise.all([
      buy("r1", { eventId: event.id, tierId: tier, quantity: 1 }),
      buy("r2", { eventId: event.id, tierId: tier, quantity: 1 }),
      buy("r3", { eventId: event.id, tierId: tier, quantity: 1 }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 409]);
    const row = await db.ticketTier.findUniqueOrThrow({ where: { id: tier } });
    expect(row.quantitySold).toBe(2);
  });

  it("lets a buyer retry checkout without being blocked by their own unpaid order", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [{ name: "Last seat", priceKip: 50000, quantityTotal: 1 }],
    });
    const tier = event.tiers[0].id;
    const first = await buy("retry1", { eventId: event.id, tierId: tier, quantity: 1 });
    expect(first.status).toBe(200);
    // Someone else still cannot take the seat the first buyer is paying for.
    expect((await buy("retry2", { eventId: event.id, tierId: tier, quantity: 1 })).status).toBe(
      409,
    );
    // The same buyer starting checkout again replaces their unpaid order.
    const again = await buy("retry1", { eventId: event.id, tierId: tier, quantity: 1 });
    expect(again.status).toBe(200);
    const old = await db.order.findUniqueOrThrow({
      where: { id: first.body.order.id },
      include: { items: true },
    });
    expect(old.status).toBe("cancelled");
    expect(old.items.every((i) => i.status === "void")).toBe(true);
    const row = await db.ticketTier.findUniqueOrThrow({ where: { id: tier } });
    expect(row.quantitySold).toBe(1);
  });

  it("respects the per-order limit", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [{ name: "Limited", priceKip: 1000, perOrderLimit: 2 }],
    });
    expect(
      (await buy("b4", { eventId: event.id, tierId: event.tiers[0].id, quantity: 3 })).status,
    ).toBe(422);
  });

  it("counts every ticket a person holds toward the organizer's limit", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [
        { name: "Free A", priceKip: 0, quantityTotal: 20 },
        { name: "Free B", priceKip: 0, quantityTotal: 20 },
      ],
    });
    await db.event.update({ where: { id: event.id }, data: { maxTicketsPerOrder: 2 } });
    const [a, b] = event.tiers.map((t) => t.id);
    const take = (who: string, tierId: string, quantity: number) =>
      buy(who, { eventId: event.id, tierId, quantity });

    expect((await take("limited", a, 3)).status).toBe(422);
    const first = await take("limited", a, 2);
    expect(first.status).toBe(200);
    // Neither a second order nor another ticket type gets around the limit.
    const more = await take("limited", a, 1);
    expect(more.status).toBe(422);
    expect(more.body.error).toBe("The limit is 2 per person and you already have 2");
    expect((await take("limited", b, 1)).status).toBe(422);
    // Other people are not affected.
    expect((await take("someone-new", a, 2)).status).toBe(200);

    // Cancelling makes room again.
    await request(app)
      .post(`/api/tickets/${first.body.order.id}/refund`)
      .set(await as("limited"))
      .send({});
    expect((await take("limited", b, 2)).status).toBe(200);

    // Simultaneous orders cannot both pass the check.
    const race = await Promise.all([take("racer", a, 2), take("racer", a, 2), take("racer", b, 2)]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 422, 422]);
  });

  it("lists only the caller's own orders", async () => {
    const event = await createEvent(app, await as("org"));
    await buy("owner-of-order", {
      eventId: event.id,
      tierId: event.tiers.find((t) => t.name === "Free")!.id,
      quantity: 1,
    });
    const mine = await request(app)
      .get("/api/tickets")
      .set(await as("owner-of-order"));
    const other = await request(app)
      .get("/api/tickets")
      .set(await as("someone-else"));
    expect(mine.body.tickets).toHaveLength(1);
    expect(mine.body.tickets[0].items).toHaveLength(1);
    expect(other.body.tickets).toHaveLength(0);
  });

  it("returns a free order's stock only once when refund requests race", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [{ name: "Free seats", priceKip: 0, quantityTotal: 10 }],
    });
    await db.event.update({ where: { id: event.id }, data: { allowRefunds: true } });
    const tier = event.tiers[0].id;
    const order = await buy("free-refunder", { eventId: event.id, tierId: tier, quantity: 2 });
    expect(order.body.order.status).toBe("confirmed");

    const refund = async () =>
      request(app)
        .post(`/api/tickets/${order.body.order.id}/refund`)
        .set(await as("free-refunder"))
        .send({});
    const results = await Promise.all([refund(), refund(), refund()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);

    const row = await db.ticketTier.findUniqueOrThrow({ where: { id: tier } });
    expect(row.quantitySold).toBe(0);
  });

  it("lets a free ticket be cancelled even when the organizer does not allow refunds", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [
        { name: "Free seats", priceKip: 0, quantityTotal: 1 },
        { name: "Paid seats", priceKip: 50000, quantityTotal: 5 },
      ],
    });
    await db.event.update({ where: { id: event.id }, data: { allowRefunds: false } });
    const free = event.tiers.find((t) => t.name === "Free seats")!.id;
    const paid = event.tiers.find((t) => t.name === "Paid seats")!.id;
    const refund = async (orderId: string) =>
      request(app)
        .post(`/api/tickets/${orderId}/refund`)
        .set(await as("free-canceller"))
        .send({});

    const order = await buy("free-canceller", { eventId: event.id, tierId: free, quantity: 1 });
    expect((await buy("next-guest", { eventId: event.id, tierId: free, quantity: 1 })).status).toBe(
      409,
    );
    const cancelled = await refund(order.body.order.id);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.refund).toBeNull();
    const again = await refund(order.body.order.id);
    expect(again.status).toBe(409);
    expect(JSON.stringify(again.body)).toMatch(/already been cancelled/);
    expect(JSON.stringify(again.body)).not.toMatch(/refund/i);
    // The seat is open again for someone else.
    expect((await buy("next-guest", { eventId: event.id, tierId: free, quantity: 1 })).status).toBe(
      200,
    );

    // Paid tickets still follow the organizer's choice.
    const bought = await buy("free-canceller", { eventId: event.id, tierId: paid, quantity: 1 });
    await db.order.update({ where: { id: bought.body.order.id }, data: { status: "confirmed" } });
    const refused = await refund(bought.body.order.id);
    expect(refused.status).toBe(409);
    expect(JSON.stringify(refused.body)).toMatch(/does not allow refunds/);
  });

  it("closes buyer refund requests 48 hours before the event starts", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [{ name: "Free seats", priceKip: 0, quantityTotal: 10 }],
    });
    const tier = event.tiers[0].id;
    const setStart = (hoursFromNow: number) => {
      const start = new Date(Date.now() + hoursFromNow * 3600_000);
      const local = new Date(start.getTime() + 7 * 3600_000); // Asia/Vientiane
      return db.event.update({
        where: { id: event.id },
        data: {
          allowRefunds: true,
          startDate: new Date(`${local.toISOString().slice(0, 10)}T00:00:00Z`),
          startTime: local.toISOString().slice(11, 16),
        },
      });
    };
    const refund = async (who: string, orderId: string) =>
      request(app)
        .post(`/api/tickets/${orderId}/refund`)
        .set(await as(who))
        .send({});

    await setStart(72);
    const early = await buy("early-buyer", { eventId: event.id, tierId: tier, quantity: 1 });
    expect((await refund("early-buyer", early.body.order.id)).status).toBe(200);

    await setStart(24);
    const late = await buy("late-buyer", { eventId: event.id, tierId: tier, quantity: 1 });
    const closed = await refund("late-buyer", late.body.order.id);
    expect(closed.status).toBe(409);
    expect(JSON.stringify(closed.body)).toMatch(/48 hours/);

    // If the organizer cancels the event, the deadline no longer applies.
    await db.event.update({ where: { id: event.id }, data: { status: "cancelled" } });
    expect((await refund("late-buyer", late.body.order.id)).status).toBe(200);
  });

  it("stops selling a standard event once it is over, even if its sale window is still open", async () => {
    const free = [{ name: "Free seats", priceKip: 0, quantityTotal: 10 }];
    const over = await createEvent(app, await as("org"), {
      dateType: "fixed",
      startDate: soon(-3),
      endDate: soon(-2),
      tiers: free,
    });
    const late = await buy("over-buyer", {
      eventId: over.id,
      tierId: over.tiers[0].id,
      quantity: 1,
    });
    expect(late.status).toBe(409);
    expect(late.body.error).toBe("This event has ended");
    expect(await db.order.count({ where: { eventId: over.id } })).toBe(0);

    // On its last day it still sells.
    const today = await createEvent(app, await as("org"), {
      dateType: "fixed",
      startDate: soon(-1),
      endDate: soon(0),
      tiers: free,
    });
    expect(
      (await buy("over-buyer", { eventId: today.id, tierId: today.tiers[0].id, quantity: 1 }))
        .status,
    ).toBe(200);
  });

  it("does not let a made-up day or time move a standard event's 48-hour deadline", async () => {
    const event = await createEvent(app, await as("org"), {
      dateType: "flexible",
      allowRefunds: true,
      startDate: soon(2),
      startTime: "00:00",
      endDate: soon(9),
      dates: [{ date: soon(2) }, { date: soon(9) }],
      tiers: [{ name: "Free seats", priceKip: 0, quantityTotal: 10 }],
    });
    const cancel = async (who: string, selectedDate: string) => {
      const order = await buy(who, {
        eventId: event.id,
        tierId: event.tiers[0].id,
        quantity: 1,
        selectedDate,
        selectedTime: "23:59",
      });
      expect(order.status).toBe(200);
      const res = await request(app)
        .post(`/api/tickets/${order.body.order.id}/refund`)
        .set(await as(who))
        .send({});
      return { saved: order.body.order.selectedDate, status: res.status };
    };
    // A day the event does not have becomes its first day, and the event's own time counts.
    expect(await cancel("day-fake", "2099-01-01")).toEqual({ saved: soon(2), status: 409 });
    expect(await cancel("day-first", soon(2))).toEqual({ saved: soon(2), status: 409 });
    // A day the event does have is kept.
    expect(await cancel("day-last", soon(9))).toEqual({ saved: soon(9), status: 200 });
  });

  it("gives stock back when an unpaid order expires", async () => {
    const event = await createEvent(app, await as("org"), {
      tiers: [{ name: "Held", priceKip: 20000, quantityTotal: 1 }],
    });
    const tier = event.tiers[0].id;
    const first = await buy("h1", { eventId: event.id, tierId: tier, quantity: 1 });
    expect(first.status).toBe(200);
    expect((await buy("h2", { eventId: event.id, tierId: tier, quantity: 1 })).status).toBe(409);

    await db.$executeRaw`UPDATE "Order" SET "expiresAt" = now() - interval '1 second' WHERE id = ${first.body.order.id}::uuid`;
    expect(await releaseExpiredOrders()).toBe(1);

    expect((await buy("h2", { eventId: event.id, tierId: tier, quantity: 1 })).status).toBe(200);
  });
});
