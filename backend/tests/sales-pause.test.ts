import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { soon } from "./helpers/dates.ts";

const app = createApp();
const D1 = soon(1);

async function admin(uid: string) {
  await db.user.create({ data: { authId: uid, role: "admin" } });
  return as(uid);
}
const booking = (owner: Awaited<ReturnType<typeof as>>) =>
  createEvent(app, owner, {
    dateType: "booking",
    dates: [{ date: D1, timeSlots: ["09:00"] }],
    tiers: [{ name: "Free", priceKip: 0, quantityTotal: 50 }],
  });
const path = (id: string) => `/api/organizer/events/${id}/sales-pause`;
const ask = (id: string, who: object) =>
  request(app).post(path(id)).set(who).send({ reason: "Bus is broken" });
const review = (id: string, who: object, body: object) =>
  request(app).post(`/api/admin/sales-pauses/${id}/review`).set(who).send(body);

describe("pausing ticket sales", () => {
  it("stops sales only after an admin approves, until the organizer opens them again", async () => {
    const owner = await as("pause-host");
    const event = await booking(owner);
    const buy = async (buyer: string) =>
      request(app)
        .post("/api/tickets")
        .set(await as(buyer))
        .send({
          eventId: event.id,
          tierId: event.tiers[0].id,
          quantity: 1,
          selectedDate: D1,
          selectedTime: "09:00",
        });
    const publicEvent = async () => (await request(app).get(`/api/events/${event.id}`)).body.event;

    expect((await request(app).post(path(event.id)).set(owner).send({})).status).toBe(400);
    const asked = await ask(event.id, owner);
    expect(asked.status).toBe(201);
    expect(asked.body).toMatchObject({ paused: false, request: { status: "pending" } });
    // Still on sale while it waits.
    expect((await buy("pause-buyer-1")).status).toBe(200);
    // Organizers cannot approve their own request.
    expect((await review(event.id, owner, { approve: true })).status).toBe(403);

    const reviewer = await admin("pause-admin");
    const list = await request(app).get("/api/admin/sales-pauses").set(reviewer);
    expect(list.body.requests).toEqual([
      expect.objectContaining({ eventId: event.id, reason: "Bus is broken" }),
    ]);
    expect((await review(event.id, reviewer, { approve: true })).body.paused).toBe(true);
    expect((await publicEvent()).salesPausedAt).toBeTruthy();
    const refused = await buy("pause-buyer-2");
    expect(refused.status).toBe(409);
    expect(refused.body.error).toBe("Ticket sales are paused for this event");
    expect((await ask(event.id, owner)).status).toBe(409);
    expect((await review(event.id, reviewer, { approve: true })).status).toBe(409);
    // An edit by the organizer cannot change the pause.
    await request(app).put(`/api/events/${event.id}`).set(owner).send({ salesPausedAt: null });
    expect((await publicEvent()).salesPausedAt).toBeTruthy();
    // The ticket sold before keeps working.
    expect(
      await db.orderItem.count({ where: { order: { eventId: event.id }, status: "valid" } }),
    ).toBe(1);

    const open = await request(app).delete(path(event.id)).set(owner);
    expect(open.body).toEqual({ paused: false, request: null });
    expect((await buy("pause-buyer-2")).status).toBe(200);
  });

  it("keeps selling when an admin says no or the organizer withdraws", async () => {
    const owner = await as("pause-no-host");
    const event = await booking(owner);
    const reviewer = await admin("pause-no-admin");
    await ask(event.id, owner);
    expect((await review(event.id, reviewer, { approve: false })).status).toBe(400);
    const no = await review(event.id, reviewer, { approve: false, reason: "Call us first" });
    expect(no.status).toBe(200);
    const state = await request(app).get(path(event.id)).set(owner);
    expect(state.body).toMatchObject({
      paused: false,
      request: { status: "rejected", rejectionReason: "Call us first" },
    });
    await ask(event.id, owner);
    // An admin with an old page open cannot delete the waiting request by "opening" the sales.
    expect((await request(app).delete(path(event.id)).set(reviewer)).status).toBe(409);
    expect((await request(app).get(path(event.id)).set(owner)).body.request.status).toBe("pending");
    await request(app).delete(path(event.id)).set(owner);
    expect((await review(event.id, reviewer, { approve: true })).status).toBe(409);
    const row = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(row.salesPausedAt).toBeNull();
  });

  it("lets an admin pause any event, and only an admin open it again", async () => {
    const owner = await as("pause-admin-host");
    const event = await createEvent(app, owner, {
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 5 }],
    });
    const pause = (who: object) =>
      request(app)
        .post(`/api/admin/sales-pauses/${event.id}`)
        .set(who)
        .send({ reason: "Checking" });
    const buy = async () =>
      request(app)
        .post("/api/tickets")
        .set(await as("pause-admin-buyer"))
        .send({ eventId: event.id, tierId: event.tiers[0].id, quantity: 1 });
    expect((await pause(owner)).status).toBe(403);
    const reviewer = await admin("pause-any-admin");
    expect((await pause(reviewer)).status).toBe(201);
    expect((await pause(reviewer)).status).toBe(409);
    expect((await buy()).status).toBe(409);
    const list = await request(app).get("/api/admin/events").set(reviewer);
    expect(
      list.body.events.find((row: { id: string }) => row.id === event.id).salesPausedAt,
    ).toBeTruthy();
    const seen = await request(app).get(path(event.id)).set(owner);
    expect(seen.body).toMatchObject({ paused: true, request: { byAdmin: true } });
    expect((await request(app).delete(path(event.id)).set(owner)).status).toBe(403);
    expect((await buy()).status).toBe(409);
    expect((await request(app).delete(path(event.id)).set(reviewer)).status).toBe(200);
    expect((await buy()).status).toBe(200);
  });

  it("is only for the event's own organizer, who can ask only for booking events", async () => {
    const owner = await as("pause-own-host");
    const event = await booking(owner);
    const other = await as("pause-other-host");
    const standard = await createEvent(app, other, {});
    expect((await ask(standard.id, other)).status).toBe(409);
    expect((await ask(event.id, other)).status).toBe(403);
    expect((await request(app).get(path(event.id)).set(other)).status).toBe(403);
    expect((await request(app).delete(path(event.id)).set(other)).status).toBe(403);
    expect((await request(app).get("/api/admin/sales-pauses").set(owner)).status).toBe(403);
  });
});
