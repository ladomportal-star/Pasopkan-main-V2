import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { soon } from "./helpers/dates.ts";
const D2 = soon(2);
const D3 = soon(3);
const D4 = soon(4);

const app = createApp();

const order = async (buyer: string, eventId: string, tierId: string, date: string, time: string) =>
  request(app)
    .post("/api/tickets")
    .set(await as(buyer))
    .send({ eventId, tierId, quantity: 1, selectedDate: date, selectedTime: time });

describe("organizer booking day settings", () => {
  it("stops online bookings on closed days and paused slots, and shows them on the event", async () => {
    const owner = await as("overrides-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [
        { date: D2, timeSlots: ["09:00", "13:00"] },
        { date: D3, timeSlots: ["09:00", "13:00"] },
      ],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const tierId = event.tiers[0].id;

    const saved = await request(app)
      .put(`/api/organizer/events/${event.id}/booking-overrides`)
      .set(owner)
      .send({
        overrides: {
          [D2]: { isClosed: true, notes: "Staff holiday" },
          [D3]: { slotOverrides: { "09:00": { isPaused: true } } },
        },
      });
    expect(saved.status).toBe(200);

    const closedDay = await order("overrides-buyer-1", event.id, tierId, D2, "13:00");
    expect(closedDay.status).toBe(422);
    expect(closedDay.body.error).toMatch(/closed/i);

    const pausedSlot = await order("overrides-buyer-2", event.id, tierId, D3, "09:00");
    expect(pausedSlot.status).toBe(422);
    expect(pausedSlot.body.error).toMatch(/paused/i);

    const openSlot = await order("overrides-buyer-3", event.id, tierId, D3, "13:00");
    expect(openSlot.status).toBe(200);

    const page = await request(app).get(`/api/events/${event.id}`);
    expect(page.status).toBe(200);
    expect(page.body.event.bookingClosures).toEqual({
      [D2]: { closed: true, pausedSlots: [] },
      [D3]: { closed: false, pausedSlots: ["09:00"] },
    });
    // Organizer notes are never shown to buyers.
    expect(JSON.stringify(page.body.event)).not.toContain("Staff holiday");
  });

  it("keeps taking bookings when an old sale end date is stored on the event", async () => {
    const event = await createEvent(app, await as("old-window-host"), {
      dateType: "booking",
      dates: [{ date: D4, timeSlots: ["10:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
      privateDetails: {
        ticketSaleWindows: [{ saleStartDate: "2020-01-01", saleEndDate: "2020-02-01" }],
      },
    });
    expect(
      (await order("old-window-buyer", event.id, event.tiers[0].id, D4, "10:00")).status,
    ).toBe(200);
  });

  it("counts the per-person limit for each visit day", async () => {
    const D5 = soon(5);
    const event = await createEvent(app, await as("day-limit-host"), {
      dateType: "booking",
      dates: [
        { date: D4, timeSlots: ["10:00", "14:00"] },
        { date: D5, timeSlots: ["10:00"] },
      ],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    await db.event.update({ where: { id: event.id }, data: { maxTicketsPerOrder: 1 } });
    const tier = event.tiers[0].id;
    // A walk-in the host adds at the desk is not the host's own ticket.
    const walkin = await request(app)
      .post(`/api/organizer/events/${event.id}/walkin`)
      .set(await as("day-limit-host"))
      .send({ attendeeName: "Desk Guest", quantity: 1, selectedDate: D4, selectedTime: "10:00" });
    expect(walkin.status).toBeLessThan(300);
    expect((await order("day-limit-host", event.id, tier, D4, "10:00")).status).toBe(200);

    expect((await order("regular", event.id, tier, D4, "10:00")).status).toBe(200);
    expect((await order("regular", event.id, tier, D4, "14:00")).status).toBe(422);
    expect((await order("regular", event.id, tier, D5, "10:00")).status).toBe(200);
  });

  it("opens the day again when the organizer reopens it", async () => {
    const owner = await as("reopen-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D4, timeSlots: ["10:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const put = (overrides: object) =>
      request(app)
        .put(`/api/organizer/events/${event.id}/booking-overrides`)
        .set(owner)
        .send({ overrides });
    await put({ [D4]: { isClosed: true } });
    expect((await order("reopen-buyer-1", event.id, event.tiers[0].id, D4, "10:00")).status).toBe(
      422,
    );
    await put({ [D4]: { isClosed: false } });
    expect((await order("reopen-buyer-2", event.id, event.tiers[0].id, D4, "10:00")).status).toBe(
      200,
    );
  });
});
