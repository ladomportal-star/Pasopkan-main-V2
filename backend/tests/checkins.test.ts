import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { db } from "../src/config/database.ts";

const app = createApp();

async function ticketCode(tier: "Free" | "General") {
  const event = await createEvent(app, await as("gate-host"));
  const res = await request(app)
    .post("/api/tickets")
    .set(await as("attendee"))
    .send({ eventId: event.id, tierId: event.tiers.find((t) => t.name === tier)!.id, quantity: 1 });
  return { event, code: res.body.items[0].ticketCode as string };
}

const scan = async (body: Record<string, unknown>) =>
  request(app)
    .post("/api/checkins")
    .set(await as("gate-host"))
    .send(body);

describe("check-ins", () => {
  it("requires sign-in and a valid body", async () => {
    expect((await request(app).post("/api/checkins").send({})).status).toBe(401);
    expect((await scan({})).status).toBe(400);
    expect((await request(app).get("/api/checkins")).status).toBe(401);
  });

  it("checks a paid-for ticket in once; scanning it again is idempotent", async () => {
    const { event, code } = await ticketCode("Free");
    const first = await scan({ ticketCode: code, eventId: event.id });
    expect(first.status).toBe(201);
    expect(first.body.status).toBe("checked_in");
    expect(first.body.checkIn.checkedInBy).toBe("gate-host@test.local");

    const again = await scan({ ticketCode: code, eventId: event.id });
    expect(again.status).toBe(200);
    expect(again.body.status).toBe("already_checked_in");

    const list = await request(app)
      .get(`/api/checkins?eventId=${event.id}`)
      .set(await as("gate-host"));
    expect(list.body.checkIns).toHaveLength(1);
  });

  it("refuses a ticket whose order has not been paid", async () => {
    const { event, code } = await ticketCode("General"); // paid tier, still pending
    const res = await scan({ ticketCode: code, eventId: event.id });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/not been paid/);
    const preview = await request(app)
      .get(`/api/checkins/lookup/${code}`)
      .set(await as("gate-host"));
    expect(preview.body.ticket.orderStatus).toBe("pending");
    expect(preview.body.ticket.itemStatus).toBe("pending");
  });

  it("rejects a refunded ticket even when its order was previously confirmed", async () => {
    const { event, code } = await ticketCode("Free");
    await db.orderItem.update({ where: { ticketCode: code }, data: { status: "refunded" } });
    const preview = await request(app)
      .get(`/api/checkins/lookup/${code}`)
      .set(await as("gate-host"));
    expect(preview.status).toBe(200);
    expect(preview.body.ticket.itemStatus).toBe("refunded");
    const res = await scan({ ticketCode: code, eventId: event.id });
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/not valid/);
    expect(await db.checkIn.count({ where: { orderItem: { ticketCode: code } } })).toBe(0);
  });

  it("blocks an ordinary user from previewing or scanning a paid ticket", async () => {
    const { event, code } = await ticketCode("Free");
    const ordinary = await as("regular-attendee");
    await request(app)
      .post("/api/account/sync")
      .set(ordinary)
      .send({ email: "regular-attendee@test.local" });
    expect((await request(app).get(`/api/checkins/lookup/${code}`).set(ordinary)).status).toBe(403);
    expect(
      (
        await request(app)
          .post("/api/checkins")
          .set(ordinary)
          .send({ ticketCode: code, eventId: event.id })
      ).status,
    ).toBe(403);
  });

  it("404s a ticket code that doesn't match any real order (no scan-anything backdoor)", async () => {
    const { event } = await ticketCode("Free");
    const res = await scan({ ticketCode: "NOT-A-REAL-CODE", eventId: event.id });
    expect(res.status).toBe(404);
  });

  it("lookup previews a real ticket without checking it in, then reflects the check-in", async () => {
    const { event, code } = await ticketCode("Free");

    const miss = await request(app)
      .get("/api/checkins/lookup/NOT-A-REAL-CODE")
      .set(await as("gate-host"));
    expect(miss.status).toBe(404);

    const before = await request(app)
      .get(`/api/checkins/lookup/${code}`)
      .set(await as("gate-host"));
    expect(before.status).toBe(200);
    expect(before.body.ticket.ticketCode).toBe(code);
    expect(before.body.ticket.alreadyCheckedIn).toBe(false);

    await scan({ ticketCode: code, eventId: event.id });

    const after = await request(app)
      .get(`/api/checkins/lookup/${code}`)
      .set(await as("gate-host"));
    expect(after.body.ticket.alreadyCheckedIn).toBe(true);
  });

  it("gives a named staff member access through their link, for that event only", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const otherEvent = await createEvent(app, host);
    const account = async (id: string) => {
      const auth = await as(id);
      await request(app)
        .post("/api/account/sync")
        .set(auth)
        .send({ email: `${id}@test.local` });
      return auth;
    };
    const add = async (name: string) =>
      request(app)
        .post(`/api/events/${event.id}/staff`)
        .set(host)
        .send({ identifier: name, gateLabel: "Gate 2" });
    const claim = async (id: string, auth: Record<string, string>) =>
      request(app).post(`/api/staff-links/${id}/claim`).set(auth);
    const look = async (auth: Record<string, string>, eventId = event.id) =>
      (await request(app).get(`/api/checkins/lookup/${code}?eventId=${eventId}`).set(auth)).status;

    const noy = await account("staff-noy");
    const namesake = await account("staff-namesake");
    await db.user.updateMany({
      where: { authId: { in: ["staff-noy", "staff-namesake"] } },
      data: { firstName: "Noy" },
    });

    // The name alone opens nothing, whoever has that name.
    const added = await add("Noy");
    expect(added.status).toBe(201);
    expect(added.body.staff.userId).toBeNull();
    expect((await add(" noy ")).status).toBe(409);
    expect(await look(noy)).toBe(403);
    expect(await look(namesake)).toBe(403);
    expect(
      (await request(app).post(`/api/events/${event.id}/staff`).set(noy).send({ identifier: "X" }))
        .status,
    ).toBe(403);

    // The organizer can try the link without using it up; then the first account keeps it.
    const link = added.body.staff.id as string;
    expect((await claim(link, host)).status).toBe(200);
    expect((await claim(link, noy)).body.eventId).toBe(event.id);
    expect((await claim(link, noy)).status).toBe(200);
    expect((await claim(link, namesake)).status).toBe(409);
    expect(await look(namesake)).toBe(403);

    // This event only.
    const events = await request(app).get("/api/checkins/events").set(noy);
    expect(events.body.events).toEqual([
      expect.objectContaining({ id: event.id, gateLabel: "Gate 2" }),
    ]);
    const { slug } = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    const named = await request(app).get("/api/checkins/events").query({ event: slug! }).set(noy);
    expect(named.body.events).toEqual([expect.objectContaining({ id: event.id, slug })]);
    const one = await request(app).get(`/api/checkins/events?eventId=${otherEvent.id}`).set(noy);
    expect(one.body.events).toEqual([]);
    expect(await look(noy)).toBe(200);
    expect(await look(noy, otherEvent.id)).toBe(403);
    expect((await request(app).get(`/api/checkins?eventId=${otherEvent.id}`).set(noy)).status).toBe(
      403,
    );
    const scanned = await request(app)
      .post("/api/checkins")
      .set(noy)
      .send({ ticketCode: code, eventId: event.id });
    expect(scanned.status).toBe(201);

    // Removing them works at once, and the old link stays dead.
    const removed = await request(app).delete(`/api/events/${event.id}/staff/${link}`).set(host);
    expect(removed.status).toBe(200);
    expect(await look(noy)).toBe(403);
    expect((await claim(link, noy)).status).toBe(404);

    // The same person can be added again.
    const again = await add("Noy");
    expect(again.status).toBe(201);
    expect((await claim(again.body.staff.id, noy)).status).toBe(200);
    expect(await look(noy)).toBe(200);
  });

  it("lets only one account take a staff link opened by two at once", async () => {
    const { event } = await ticketCode("Free");
    const added = await request(app)
      .post(`/api/events/${event.id}/staff`)
      .set(await as("gate-host"))
      .send({ identifier: "Kham" });
    const auths = await Promise.all([as("race-one"), as("race-two")]);
    for (const auth of auths) await request(app).post("/api/account/sync").set(auth).send({});
    const results = await Promise.all(
      auths.map((auth) =>
        request(app).post(`/api/staff-links/${added.body.staff.id}/claim`).set(auth),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it("does not move a used ticket to another day or sell past the limit at the desk", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const item = await db.orderItem.findUniqueOrThrow({ where: { ticketCode: code } });
    const move = async () =>
      (
        await request(app)
          .patch(`/api/organizer/events/${event.id}/attendees/${item.id}/schedule`)
          .set(host)
          .send({ selectedDate: "2026-12-30", selectedTime: "09:00" })
      ).status;
    expect(await move()).toBe(200);
    await scan({ ticketCode: code, eventId: event.id });
    expect(await move()).toBe(409);

    const general = event.tiers.find((t) => t.name === "General")!;
    const sell = () =>
      request(app).post(`/api/organizer/events/${event.id}/walkin`).set(host).send({
        attendeeName: "Desk",
        tierId: general.id,
        quantity: 3,
        selectedDate: "2026-12-30",
        markCheckedIn: false,
      });
    const sales = await Promise.all([sell(), sell()]);
    expect(sales.map((r) => r.status).sort()).toEqual([201, 409]);
    const tier = await db.ticketTier.findUniqueOrThrow({ where: { id: general.id } });
    expect(tier.quantitySold).toBe(3);
  });

  it("accepts a typed code in lower case and returns the real code", async () => {
    const { code } = await ticketCode("Free");
    const res = await request(app)
      .get(`/api/checkins/lookup/${code.toLowerCase()}`)
      .set(await as("gate-host"));
    expect(res.status).toBe(200);
    expect(res.body.ticket.ticketCode).toBe(code);
  });

  it("shows the booked day for booking events only", async () => {
    const { event, code } = await ticketCode("Free");
    const lookup = async () =>
      (
        await request(app)
          .get(`/api/checkins/lookup/${code}`)
          .set(await as("gate-host"))
      ).body.ticket;
    await db.order.updateMany({
      where: { eventId: event.id },
      data: { selectedDate: "2026-12-30T00:00:00.000Z", selectedTime: "09:00 - 11:00" },
    });
    expect(await lookup()).toMatchObject({ selectedDate: null, selectedTime: null });
    await db.event.update({ where: { id: event.id }, data: { dateType: "booking" } });
    expect(await lookup()).toMatchObject({
      selectedDate: "2026-12-30",
      selectedTime: "09:00 - 11:00",
    });
  });

  it("names phone-only staff and gives the scanner their gate", async () => {
    const { event, code } = await ticketCode("Free");
    const staffAuth = await as("phone-gate-staff");
    await request(app).post("/api/account/sync").set(staffAuth).send({});
    const user = await db.user.update({
      where: { authId: "phone-gate-staff" },
      data: { email: "", firstName: "Kham", lastName: "Gate" },
    });
    await db.eventStaff.create({
      data: { eventId: event.id, userId: user.id, assignedByUserId: user.id, gateLabel: "Gate 2" },
    });
    const events = await request(app).get("/api/checkins/events").set(staffAuth);
    expect(events.body.events).toEqual([
      expect.objectContaining({ id: event.id, gateLabel: "Gate 2" }),
    ]);
    const res = await request(app)
      .post("/api/checkins")
      .set(staffAuth)
      .send({ ticketCode: code, eventId: event.id });
    expect(res.status).toBe(201);
    expect(res.body.checkIn.checkedInBy).toBe("Kham Gate");
  });

  it("tells lost access apart from a ticket for another event", async () => {
    const { event, code } = await ticketCode("Free");
    const other = await createEvent(app, await as("gate-host"));
    const look = async (eventId: string, who: string) =>
      request(app)
        .get(`/api/checkins/lookup/${code}?eventId=${eventId}`)
        .set(await as(who));
    expect((await look(event.id, "gate-host")).status).toBe(200);
    expect((await look(other.id, "gate-host")).status).toBe(409);
    expect((await look(event.id, "attendee")).status).toBe(403);
  });

  it("finds a walk-in code typed in capitals", async () => {
    const { code } = await ticketCode("Free");
    await db.orderItem.update({
      where: { ticketCode: code },
      data: { ticketCode: "tk_walk_ab12cd34" },
    });
    const res = await request(app)
      .get("/api/checkins/lookup/TK_WALK_AB12CD34")
      .set(await as("gate-host"));
    expect(res.body.ticket.ticketCode).toBe("tk_walk_ab12cd34");
  });

  it("says whether a repeated check-in was the caller's own", async () => {
    const { event, code } = await ticketCode("Free");
    await scan({ ticketCode: code, eventId: event.id });
    const mine = await scan({ ticketCode: code, eventId: event.id });
    expect(mine.body).toMatchObject({ status: "already_checked_in", checkedInByYou: true });
    await db.user.create({
      data: { authId: "scan-admin", email: "scan-admin@test.local", role: "admin" },
    });
    const theirs = await request(app)
      .post("/api/checkins")
      .set(await as("scan-admin"))
      .send({ ticketCode: code, eventId: event.id });
    expect(theirs.body.checkedInByYou).toBe(false);
  });

  it("lets only one win when a free ticket is scanned and cancelled together", async () => {
    for (let i = 0; i < 6; i++) {
      const { event, code } = await ticketCode("Free");
      await db.event.update({
        where: { id: event.id },
        data: { startDate: new Date(Date.now() + 30 * 86_400_000) },
      });
      const { orderId } = await db.orderItem.findUniqueOrThrow({ where: { ticketCode: code } });
      const attendee = await as("attendee");
      const [scanned, cancelled] = await Promise.all([
        scan({ ticketCode: code, eventId: event.id }),
        request(app).post(`/api/tickets/${orderId}/refund`).set(attendee).send({}),
      ]);
      expect([scanned.status === 201, cancelled.status === 200].filter(Boolean)).toHaveLength(1);
    }
  });
});
