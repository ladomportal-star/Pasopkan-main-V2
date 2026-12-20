import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";

const app = createApp();

describe("event dates and ticket quantities", () => {
  it("answers 400, not 500, when a date is not a real date", async () => {
    const owner = await as("bad-date-host");
    const event = await createEvent(app, owner, { status: "draft" });
    const res = await request(app)
      .put(`/api/events/${event.id}`)
      .set(owner)
      .send({ dateType: "booking", startDate: "Mon", endDate: "Fri" });
    expect(res.status).toBe(400);
    const dates = await request(app)
      .put(`/api/events/${event.id}`)
      .set(owner)
      .send({ dates: [{ date: "Sat", timeSlots: ["09:00"] }] });
    expect(dates.status).toBe(400);
  });

  it("answers 400, not 500, for a ticket quantity of 0", async () => {
    const owner = await as("zero-qty-host");
    const event = await createEvent(app, owner, { status: "draft" });
    const res = await request(app)
      .put(`/api/events/${event.id}`)
      .set(owner)
      .send({ tiers: [{ name: "Standard", priceKip: 1000, quantityTotal: 0 }] });
    expect(res.status).toBe(400);
  });

  it("saves a booking event with real dates and time slots", async () => {
    const owner = await as("booking-host");
    const event = await createEvent(app, owner, { status: "draft" });
    const res = await request(app)
      .put(`/api/events/${event.id}`)
      .set(owner)
      .send({
        dateType: "booking",
        startDate: "2027-01-04",
        endDate: "2027-01-08",
        startTime: "09:00",
        dates: [
          { date: "2027-01-04", timeSlots: ["09:00", "13:00"] },
          { date: "2027-01-08", timeSlots: ["09:00", "13:00"] },
        ],
        tiers: [{ name: "Standard", priceKip: 1000, quantityTotal: null }],
      });
    expect(res.status).toBe(200);
    expect(res.body.event.dateType).toBe("booking");
    expect(res.body.event.dates).toHaveLength(2);
  });
});
