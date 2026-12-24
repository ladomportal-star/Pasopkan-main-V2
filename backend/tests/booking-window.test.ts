import request from "supertest";
import { soon } from "./helpers/dates.ts";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import {
  BOOKING_WINDOW_DAYS,
  extendBookingWindows,
  hasSlotStarted,
} from "../src/services/booking-window.service.ts";

const app = createApp();
const day = (d: Date) => d.toISOString().slice(0, 10);

describe("booking events have no end date", () => {
  it("keeps adding the event's weekdays so it can always be booked months ahead", async () => {
    const owner = await as("window-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [
        { date: "2099-10-01", timeSlots: ["09:00"] },
        { date: "2099-10-02", timeSlots: ["10:00", "14:00"] },
      ],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const draft = await createEvent(app, owner, {
      status: "draft",
      dateType: "booking",
      dates: [{ date: "2099-10-01", timeSlots: ["09:00"] }],
    });

    const now = new Date("2099-10-01T05:00:00Z");
    expect(await extendBookingWindows(now)).toBeGreaterThan(4);

    const rows = await db.eventDate.findMany({
      where: { eventId: event.id },
      orderBy: { date: "asc" },
    });
    const last = new Date(
      Date.parse("2099-10-01T00:00:00Z") + (BOOKING_WINDOW_DAYS - 1) * 86_400_000,
    );
    // Only the event's own weekdays, each with that weekday's slots, up to the window's end.
    const weekdays = new Set([
      new Date("2099-10-01").getUTCDay(),
      new Date("2099-10-02").getUTCDay(),
    ]);
    expect(rows.every((r) => weekdays.has(r.date.getUTCDay()))).toBe(true);
    expect(day(rows[rows.length - 1].date) <= day(last)).toBe(true);
    expect(day(rows[rows.length - 1].date) > day(new Date(last.getTime() - 7 * 86_400_000))).toBe(
      true,
    );
    const sameAsSecond = rows.filter(
      (r) => r.date.getUTCDay() === new Date("2099-10-02").getUTCDay(),
    );
    expect(sameAsSecond.every((r) => JSON.stringify(r.timeSlots) === '["10:00","14:00"]')).toBe(
      true,
    );
    const saved = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(day(saved.endDate!)).toBe(day(rows[rows.length - 1].date));

    // Running again the same day adds nothing; a week later it adds the next week's days.
    expect(await extendBookingWindows(now)).toBe(0);
    expect(await extendBookingWindows(new Date(now.getTime() + 7 * 86_400_000))).toBe(2);
    // Drafts are not extended.
    expect(await db.eventDate.count({ where: { eventId: draft.id } })).toBe(1);
  });

  it("lets buyers book only from today up to 30 days ahead", async () => {
    const owner = await as("limit-host");
    const days = [soon(-1), soon(0), soon(29), soon(30)];
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: days.map((date) => ({ date, timeSlots: ["00:00", "23:59"] })),
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const book = async (buyer: string, selectedDate: string, selectedTime = "23:59") =>
      (
        await request(app)
          .post("/api/tickets")
          .set(await as(buyer))
          .send({
            eventId: event.id,
            tierId: event.tiers[0].id,
            quantity: 1,
            selectedDate,
            selectedTime,
          })
      ).status;
    expect(await book("limit-1", soon(-1))).toBe(422);
    expect(await book("limit-2", soon(0))).toBe(200);
    expect(await book("limit-3", soon(29))).toBe(200);
    expect(await book("limit-4", soon(30))).toBe(422);
    // A time that has begun is off sale for today only.
    expect(await book("limit-5", soon(0), "00:00")).toBe(422);
    expect(await book("limit-6", soon(29), "00:00")).toBe(200);
  });

  it("closes a time in Laos when it starts", () => {
    const at = (time: string) => new Date(`2026-12-24T${time}:00+07:00`);
    expect(hasSlotStarted("2026-12-24", "08:00", at("07:59"))).toBe(false);
    expect(hasSlotStarted("2026-12-24", "08:00", at("08:00"))).toBe(true);
    // Laos is already on the 24th while UTC is still on the 23rd.
    expect(hasSlotStarted("2026-12-24", "08:00", at("00:30"))).toBe(false);
    expect(hasSlotStarted("2026-12-23", "23:00", at("00:30"))).toBe(true);
    expect(hasSlotStarted("2026-12-25", "08:00", at("20:00"))).toBe(false);
    // Ranges count from their start; other words never close by themselves.
    expect(hasSlotStarted("2026-12-24", "20:00 - 01:00", at("19:00"))).toBe(false);
    expect(hasSlotStarted("2026-12-24", "20:00 - 01:00", at("20:01"))).toBe(true);
    expect(hasSlotStarted("2026-12-24", "2:00 PM", at("13:00"))).toBe(false);
    expect(hasSlotStarted("2026-12-24", "Morning", at("20:00"))).toBe(false);
  });
});
