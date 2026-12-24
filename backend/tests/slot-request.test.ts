import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { soon } from "./helpers/dates.ts";
const D1 = soon(1);

const app = createApp();

async function admin(uid: string) {
  await db.user.create({ data: { authId: uid, role: "admin" } });
  return as(uid);
}

const book = async (buyer: string, eventId: string, tierId: string, time: string) =>
  request(app)
    .post("/api/tickets")
    .set(await as(buyer))
    .send({ eventId, tierId, quantity: 1, selectedDate: D1, selectedTime: time });

describe("adding time slots to a live booking event", () => {
  it("keeps the event live and opens the new slot only after an admin approves", async () => {
    const owner = await as("slots-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["09:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const tierId = event.tiers[0].id;

    const asked = await request(app)
      .post(`/api/organizer/events/${event.id}/slot-request`)
      .set(owner)
      .send({
        slots: [
          { time: "15:00", capacity: 1 },
          { time: "09:00", capacity: 5 },
        ],
      });
    expect(asked.status).toBe(201);
    // The slot that already exists is dropped; the new one waits for review.
    expect(asked.body.request).toMatchObject({
      status: "pending",
      slots: [{ time: "15:00", capacity: 1 }],
    });

    // Still on sale with its current slots, and the new slot cannot be booked yet.
    const live = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(live.status).toBe("published");
    expect((await book("slots-buyer-1", event.id, tierId, "09:00")).status).toBe(200);
    expect((await book("slots-buyer-2", event.id, tierId, "15:00")).status).toBe(422);

    // Organizers cannot approve their own request.
    const self = await request(app)
      .post(`/api/admin/slot-requests/${event.id}/review`)
      .set(owner)
      .send({ approve: true });
    expect(self.status).toBe(403);

    const reviewer = await admin("slots-admin");
    const list = await request(app).get("/api/admin/slot-requests").set(reviewer);
    expect(list.status).toBe(200);
    expect(list.body.requests).toEqual([
      expect.objectContaining({ eventId: event.id, currentSlots: ["09:00"], status: "pending" }),
    ]);

    const approved = await request(app)
      .post(`/api/admin/slot-requests/${event.id}/review`)
      .set(reviewer)
      .send({ approve: true });
    expect(approved.status).toBe(200);
    expect(approved.body.request.status).toBe("approved");

    expect((await book("slots-buyer-3", event.id, tierId, "15:00")).status).toBe(200);
    // The approved capacity of 1 is enforced.
    expect((await book("slots-buyer-4", event.id, tierId, "15:00")).status).toBe(409);

    const again = await request(app)
      .post(`/api/admin/slot-requests/${event.id}/review`)
      .set(reviewer)
      .send({ approve: true });
    expect(again.status).toBe(409);
  });

  it("leaves the slots unchanged when an admin rejects, and needs a reason", async () => {
    const owner = await as("slots-reject-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["09:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    await request(app)
      .post(`/api/organizer/events/${event.id}/slot-request`)
      .set(owner)
      .send({ slots: [{ time: "18:00", capacity: 10 }] });
    const reviewer = await admin("slots-reject-admin");
    const noReason = await request(app)
      .post(`/api/admin/slot-requests/${event.id}/review`)
      .set(reviewer)
      .send({ approve: false });
    expect(noReason.status).toBe(400);
    const rejected = await request(app)
      .post(`/api/admin/slot-requests/${event.id}/review`)
      .set(reviewer)
      .send({ approve: false, reason: "Venue closes at 17:00" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.request).toMatchObject({
      status: "rejected",
      rejectionReason: "Venue closes at 17:00",
    });
    const seen = await request(app)
      .get(`/api/organizer/events/${event.id}/slot-request`)
      .set(owner);
    expect(seen.body.request.status).toBe("rejected");
    expect((await book("slots-reject-buyer", event.id, event.tiers[0].id, "18:00")).status).toBe(
      422,
    );
  });

  it("refuses requests from other organizers, bad times and unpublished events", async () => {
    const owner = await as("slots-rules-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["09:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const stranger = await as("slots-stranger");
    await db.user.upsert({
      where: { authId: "slots-stranger" },
      create: { authId: "slots-stranger", role: "organizer" },
      update: {},
    });
    const url = `/api/organizer/events/${event.id}/slot-request`;
    expect(
      (
        await request(app)
          .post(url)
          .set(stranger)
          .send({ slots: [{ time: "10:00", capacity: 5 }] })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(url)
          .set(owner)
          .send({ slots: [{ time: "25:00", capacity: 5 }] })
      ).status,
    ).toBe(400);
    const draft = await createEvent(app, owner, {
      status: "draft",
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["09:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    expect(
      (
        await request(app)
          .post(`/api/organizer/events/${draft.id}/slot-request`)
          .set(owner)
          .send({ slots: [{ time: "10:00", capacity: 5 }] })
      ).status,
    ).toBe(409);
  });

  it("removes a slot only after approval and only when it has no upcoming bookings", async () => {
    const owner = await as("slots-remove-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["09:00", "13:00", "17:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const tierId = event.tiers[0].id;
    const url = `/api/organizer/events/${event.id}/slot-request`;

    // 13:00 has a booking, so it cannot be removed yet.
    expect((await book("slots-remove-buyer-1", event.id, tierId, "13:00")).status).toBe(200);
    const blocked = await request(app)
      .post(url)
      .set(owner)
      .send({ removeSlots: ["13:00"] });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error).toMatch(/13:00/);

    const asked = await request(app)
      .post(url)
      .set(owner)
      .send({ removeSlots: ["17:00"] });
    expect(asked.status).toBe(201);
    expect(asked.body.request).toMatchObject({
      status: "pending",
      slots: [],
      removeSlots: ["17:00"],
    });
    // Still bookable until an admin approves.
    expect((await book("slots-remove-buyer-2", event.id, tierId, "17:00")).status).toBe(200);

    // That booking now blocks the approval.
    const reviewer = await admin("slots-remove-admin");
    const review = () =>
      request(app)
        .post(`/api/admin/slot-requests/${event.id}/review`)
        .set(reviewer)
        .send({ approve: true });
    expect((await review()).status).toBe(409);

    // A slot without bookings is removed on approval.
    await db.siteSetting.delete({ where: { id: `booking_slot_request:${event.id}` } });
    expect(
      (
        await request(app)
          .post(url)
          .set(owner)
          .send({ removeSlots: ["09:00"] })
      ).status,
    ).toBe(201);
    expect((await review()).status).toBe(200);
    expect((await book("slots-remove-buyer-3", event.id, tierId, "09:00")).status).toBe(422);
    const day = await db.eventDate.findFirstOrThrow({ where: { eventId: event.id } });
    expect(day.timeSlots).toEqual(["13:00", "17:00"]);
  });

  it("ignores a removed slot that only past days still have", async () => {
    const owner = await as("slots-past-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["11:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    await db.eventDate.create({
      data: {
        eventId: event.id,
        date: new Date("2026-01-05T00:00:00Z"),
        timeSlots: ["09:00", "11:00"],
      },
    });
    const ask = (body: object) =>
      request(app).post(`/api/organizer/events/${event.id}/slot-request`).set(owner).send(body);

    // 09:00 is already gone, so removing it changes nothing and 11:00 is the last slot.
    expect((await ask({ slots: [], removeSlots: ["09:00"] })).status).toBe(400);
    expect((await ask({ slots: [], removeSlots: ["11:00"] })).status).toBe(409);
    // It can be added again.
    const again = await ask({ slots: [{ time: "09:00", capacity: 3 }] });
    expect(again.status).toBe(201);
    expect(again.body.request.slots).toEqual([{ time: "09:00", capacity: 3 }]);
  });

  it("keeps at least one time slot", async () => {
    const owner = await as("slots-last-host");
    const event = await createEvent(app, owner, {
      dateType: "booking",
      dates: [{ date: D1, timeSlots: ["09:00"] }],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
    });
    const res = await request(app)
      .post(`/api/organizer/events/${event.id}/slot-request`)
      .set(owner)
      .send({ removeSlots: ["09:00"] });
    expect(res.status).toBe(409);
  });
});
