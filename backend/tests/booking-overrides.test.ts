import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";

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
        { date: "2099-12-01", timeSlots: ["09:00", "13:00"] },
        { date: "2099-12-02", timeSlots: ["09:00", "13:00"] },
      ],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const tierId = event.tiers[0].id;

    const saved = await request(app)
      .put(`/api/organizer/events/${event.id}/booking-overrides`)
      .set(owner)
      .send({
        overrides: {
          "2099-12-01": { isClosed: true, notes: "Staff holiday" },
          "2099-12-02": { slotOverrides: { "09:00": { isPaused: true } } },
        },
      });
    expect(saved.status).toBe(200);

    const closedDay = await order("overrides-buyer-1", event.id, tierId, "2099-12-01", "13:00");
    expect(closedDay.status).toBe(422);
    expect(closedDay.body.error).toMatch(/closed/i);

    const pausedSlot = await order("overrides-buyer-2", event.id, tierId, "2099-12-02", "09:00");
    expect(pausedSlot.status).toBe(422);
    expect(pausedSlot.body.error).toMatch(/paused/i);

    const openSlot = await order("overrides-buyer-3", event.id, tierId, "2099-12-02", "13:00");
    expect(openSlot.status).toBe(200);

    const page = await request(app).get(`/api/events/${event.id}`);
    expect(page.status).toBe(200);
    expect(page.body.event.bookingClosures).toEqual({
      "2099-12-01": { closed: true, pausedSlots: [] },
      "2099-12-02": { closed: false, pausedSlots: ["09:00"] },
    });
    // Organizer notes are never shown to buyers.
    expect(JSON.stringify(page.body.event)).not.toContain("Staff holiday");
  });

  it("opens the day again when the organizer reopens it", async () => {
    const owner = await as("reopen-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: "2099-11-01", timeSlots: ["10:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const put = (overrides: object) =>
      request(app)
        .put(`/api/organizer/events/${event.id}/booking-overrides`)
        .set(owner)
        .send({ overrides });
    await put({ "2099-11-01": { isClosed: true } });
    expect(
      (await order("reopen-buyer-1", event.id, event.tiers[0].id, "2099-11-01", "10:00")).status,
    ).toBe(422);
    await put({ "2099-11-01": { isClosed: false } });
    expect(
      (await order("reopen-buyer-2", event.id, event.tiers[0].id, "2099-11-01", "10:00")).status,
    ).toBe(200);
  });
});
