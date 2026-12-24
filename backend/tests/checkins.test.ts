import {
  checkInOpensOn,
  isBookedNow,
  isTicketOver,
} from "../src/services/booking-window.service.ts";
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { db } from "../src/config/database.ts";
import { ageFrom } from "../src/services/event-registration.ts";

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
    await db.orderItem.update({
      where: { ticketCode: code },
      data: { status: "refunded", attendeeName: "Noy" },
    });
    const preview = await request(app)
      .get(`/api/checkins/lookup/${code}`)
      .set(await as("gate-host"));
    expect(preview.status).toBe(200);
    // The gate names the guest and ticket type when it turns a cancelled ticket away.
    expect(preview.body.ticket).toMatchObject({
      itemStatus: "refunded",
      attendeeName: "Noy",
      tierName: "Free",
    });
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

  it("lets a named staff member scan with their link and no account, for that event only", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const otherEvent = await createEvent(app, host);
    const add = async (name: string) =>
      request(app)
        .post(`/api/events/${event.id}/staff`)
        .set(host)
        .send({ identifier: name, gateLabel: "Gate 2" });
    const events = (key: string) =>
      request(app).get("/api/checkins/events").set("X-Staff-Key", key);
    const look = async (key: string, eventId = event.id) =>
      request(app).get(`/api/checkins/lookup/${code}?eventId=${eventId}`).set("X-Staff-Key", key);

    const added = await add("Noy");
    expect(added.status).toBe(201);
    expect(added.body.staff.openedAt).toBeNull();
    expect((await add(" noy ")).status).toBe(409);
    const noy = added.body.staff.id as string;
    const kham = (await add("Kham")).body.staff.id as string;

    // The link opens its own event only, whatever event is asked for.
    const mine = await events(noy).query({ event: otherEvent.id });
    expect(mine.body.events).toEqual([
      expect.objectContaining({ id: event.id, staffName: "Noy", gateLabel: "Gate 2" }),
    ]);
    const list = await request(app).get(`/api/events/${event.id}/staff`).set(host);
    const opened = (id: string) =>
      list.body.staff.find((s: { id: string }) => s.id === id).openedAt;
    expect(opened(noy)).toBeTruthy();
    expect(opened(kham)).toBeNull();
    expect((await look(noy, otherEvent.id)).status).toBe(403);
    expect(
      (await request(app).get(`/api/checkins?eventId=${otherEvent.id}`).set("X-Staff-Key", noy))
        .status,
    ).toBe(403);
    // It is not a login: nothing else opens with it.
    expect(
      (await request(app).get(`/api/events/${event.id}/staff`).set("X-Staff-Key", noy)).status,
    ).toBe(401);

    // Contact details stay hidden from a link that could be forwarded.
    await db.orderItem.update({
      where: { ticketCode: code },
      data: { attendeeEmail: "guest@test.local", attendeePhone: "+8562055501234" },
    });
    const seen = await look(noy);
    expect(seen.status).toBe(200);
    expect(seen.body.ticket).toMatchObject({ attendeeEmail: null, attendeePhone: "••••1234" });

    const scanAs = (key: string) =>
      request(app)
        .post("/api/checkins")
        .set("X-Staff-Key", key)
        .send({ ticketCode: code, eventId: event.id });
    const first = await scanAs(noy);
    expect(first.status).toBe(201);
    expect(first.body.checkIn.checkedInBy).toBe("Noy");
    expect((await scanAs(noy)).body).toMatchObject({
      status: "already_checked_in",
      checkedInByYou: true,
    });
    const second = await scanAs(kham);
    expect(second.body).toMatchObject({ status: "already_checked_in", checkedInByYou: false });
    // One staff member must never receive another's link secret.
    const kept = await request(app)
      .get(`/api/checkins?eventId=${event.id}`)
      .set("X-Staff-Key", kham);
    expect(kept.body.checkIns[0].checkedInBy).toBe("Noy");
    for (const res of [second, kept, await look(kham)]) expect(res.text).not.toContain(noy);
    const attendees = await request(app)
      .get(`/api/organizer/events/${event.id}/attendees`)
      .set(host);
    expect(attendees.body.attendees[0].checkedInBy).toBe("Noy");

    // Removing them works at once; unknown and broken links are refused the same way.
    await request(app).delete(`/api/events/${event.id}/staff/${noy}`).set(host).expect(200);
    expect((await look(noy)).status).toBe(410);
    expect((await scanAs(noy)).status).toBe(410);
    expect((await events(noy)).status).toBe(410);
    expect((await events("00000000-0000-4000-8000-000000000000")).status).toBe(410);
    expect((await events("not-a-key")).status).toBe(410);
    expect((await request(app).get("/api/checkins/events")).status).toBe(401);
    expect((await add("Noy")).status).toBe(201);
  });

  it("keeps access for staff whose account was already linked", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const staff = await as("linked-staff");
    await request(app).post("/api/account/sync").set(staff).send({});
    const look = async () =>
      (await request(app).get(`/api/checkins/lookup/${code}?eventId=${event.id}`).set(staff))
        .status;
    expect(await look()).toBe(403);
    const added = await request(app)
      .post(`/api/events/${event.id}/staff`)
      .set(host)
      .send({ identifier: "Linked" });
    const user = await db.user.findUniqueOrThrow({ where: { authId: "linked-staff" } });
    await db.eventStaff.update({ where: { id: added.body.staff.id }, data: { userId: user.id } });
    const events = await request(app).get("/api/checkins/events").set(staff);
    expect(events.body.events).toEqual([expect.objectContaining({ id: event.id })]);
    expect(await look()).toBe(200);
    await request(app)
      .delete(`/api/events/${event.id}/staff/${added.body.staff.id}`)
      .set(host)
      .expect(200);
    expect(await look()).toBe(403);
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

  it("refuses a booking on any day but its own", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const day = (offset: number) =>
      new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
    const book = (selectedDate: string) =>
      db.order.updateMany({
        where: { eventId: event.id },
        data: { selectedDate, selectedTime: "09:00 - 11:00" },
      });
    const wrongDay = async () =>
      (await request(app).get(`/api/checkins/lookup/${code}`).set(host)).body.ticket.wrongDay;
    await db.event.update({ where: { id: event.id }, data: { dateType: "booking" } });
    for (const offset of [-1, 1]) {
      await book(day(offset));
      expect(await wrongDay()).toBe(true);
      const res = await scan({ ticketCode: code, eventId: event.id });
      expect(res.status).toBe(409);
      expect(res.body.error).toContain(day(offset).split("-").reverse().join("/"));
    }
    expect(await db.checkIn.count({ where: { orderItem: { ticketCode: code } } })).toBe(0);

    // A desk sale for tomorrow is sold, not checked in.
    const sell = async (selectedDate: string) => {
      const res = await request(app)
        .post(`/api/organizer/events/${event.id}/walkin`)
        .set(host)
        .send({ attendeeName: "Desk", quantity: 1, selectedDate, markCheckedIn: true });
      expect(res.status).toBe(201);
      const item = await db.orderItem.findFirstOrThrow({
        where: { attendeeName: "Desk" },
        orderBy: { createdAt: "desc" },
      });
      return item.status;
    };
    expect(await sell(day(1))).toBe("valid");
    expect(await sell(day(0))).toBe("checked_in");

    await book(day(0));
    expect(await wrongDay()).toBe(false);
    expect((await scan({ ticketCode: code, eventId: event.id })).status).toBe(201);
  });

  it("tells the guest when the organizer moves a booking, and refuses days that are over", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const day = (offset: number) =>
      new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
    await db.event.update({ where: { id: event.id }, data: { dateType: "booking" } });
    const item = await db.orderItem.findUniqueOrThrow({
      where: { ticketCode: code },
      include: { order: true },
    });
    const move = async (selectedDate: string) =>
      (
        await request(app)
          .patch(`/api/organizer/events/${event.id}/attendees/${item.id}/schedule`)
          .set(host)
          .send({ selectedDate, selectedTime: "09:00 - 11:00" })
      ).status;
    const told = () =>
      db.notification.findMany({
        where: {
          title: "Your booking was moved",
          data: { path: ["orderId"], equals: item.orderId },
        },
      });
    expect(await move(day(-1))).toBe(422);
    expect(await move("tomorrow")).toBe(400);
    expect(await told()).toHaveLength(0);
    expect(await move(day(2))).toBe(200);
    expect(await move(day(2))).toBe(200); // saved again without a change
    const notes = await told();
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toContain(day(2).split("-").reverse().join("/"));

    const late = await request(app)
      .post(`/api/organizer/events/${event.id}/walkin`)
      .set(host)
      .send({ attendeeName: "Late", quantity: 1, selectedDate: day(-1), markCheckedIn: true });
    expect(late.status).toBe(422);
  });

  it("gives scanning its own request allowance", async () => {
    const limitOf = async (path: string) =>
      Number(/limit=(\d+)/.exec((await request(app).get(path)).headers.ratelimit ?? "")?.[1]);
    expect(await limitOf("/api/checkins/events")).toBe(5 * (await limitOf("/api/health")));
  });

  it("keeps check-in closed before the first day of a standard event", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const day = (offset: number) =>
      new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
    const startsOn = (offset: number) =>
      db.event.update({
        where: { id: event.id },
        data: { dateType: "flexible", startDate: new Date(day(offset)), startTime: "18:00" },
      });
    const opensOn = async () => [
      (await request(app).get(`/api/checkins/lookup/${code}`).set(host)).body.ticket.opensOn,
      (await request(app).get(`/api/organizer/events/${event.id}/attendees`).set(host)).body
        .checkInOpensOn,
    ];
    await startsOn(2);
    expect(await opensOn()).toEqual([day(2), day(2)]);
    const early = await scan({ ticketCode: code, eventId: event.id });
    expect(early.status).toBe(409);
    expect(early.body.error).toContain(day(2).split("-").reverse().join("/"));
    expect(await db.checkIn.count({ where: { orderItem: { ticketCode: code } } })).toBe(0);

    const desk = await request(app)
      .post(`/api/organizer/events/${event.id}/walkin`)
      .set(host)
      .send({ attendeeName: "Desk", quantity: 1, selectedDate: day(2), markCheckedIn: true });
    expect(desk.status).toBe(201);
    expect(desk.body.items[0].status).toBe("valid");

    // An earlier extra date opens it; so does the second day of a longer event.
    const extra = await db.eventDate.create({
      data: { eventId: event.id, date: new Date(day(0)) },
    });
    expect(await opensOn()).toEqual([null, null]);
    await db.eventDate.delete({ where: { id: extra.id } });
    await startsOn(-1);
    await db.event.update({ where: { id: event.id }, data: { endDate: new Date(day(0)) } });
    expect(await opensOn()).toEqual([null, null]);
    expect((await scan({ ticketCode: code, eventId: event.id })).status).toBe(201);
  });

  it("works out a guest's age on today's date in Laos", () => {
    const now = new Date("2026-12-23T18:00:00Z"); // 24 December, 01:00 in Laos
    expect(ageFrom("2008-12-24", now)).toBe("18");
    expect(ageFrom("24/12/2008", now)).toBe("18");
    expect(ageFrom("2008-12-25", now)).toBe("17");
    for (const bad of ["", null, "abc", "2030-01-01"]) expect(ageFrom(bad, now)).toBeNull();
  });

  it("shows staff only the answers the organizer chose, in the question's words", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const q = (id: string, label: string, showToStaff?: boolean) => ({
      id,
      label,
      type: "text",
      required: false,
      showToStaff,
    });
    const attendeeQuestions = [
      q("1", "Shirt size", true),
      q("2", "Allergies", false),
      q("3", "How did you hear?"),
      q("4", "Shirt size", true),
      q("5", "Meal", true),
    ];
    const setQuestions = (questions: object[]) =>
      db.eventPrivateDetails.upsert({
        where: { eventId: event.id },
        create: { eventId: event.id, attendeeQuestions: questions },
        update: { attendeeQuestions: questions },
      });
    await setQuestions(attendeeQuestions);
    const customAnswers = {
      1: "L",
      2: "SECRET-NUTS",
      3: "SECRET-AD",
      4: "M",
      "Date of birth": "SECRET-DOB",
    };
    await db.orderItem.update({
      where: { ticketCode: code },
      data: { customAnswers, attendeeEmail: "secret@test.local", attendeePhone: "+8562055501234" },
    });
    const added = await request(app)
      .post(`/api/events/${event.id}/staff`)
      .set(host)
      .send({ identifier: "Noy" });
    const link = { "X-Staff-Key": added.body.staff.id as string };
    const shown = { "Shirt size": "L", "Shirt size (2)": "M" };

    const look = () =>
      request(app).get(`/api/checkins/lookup/${code}?eventId=${event.id}`).set(link);
    const seen = await look();
    expect(seen.body.ticket.customAnswers).toEqual(shown);
    const entry = await request(app)
      .post("/api/checkins")
      .set(link)
      .send({ ticketCode: code, eventId: event.id });
    expect(entry.status).toBe(201);
    expect(entry.body.checkIn.customAnswers).toEqual(shown);
    const list = await request(app).get(`/api/checkins?eventId=${event.id}`).set(link);
    expect(list.body.checkIns[0].customAnswers).toEqual(shown);
    // Nothing private anywhere in what a forwarded link can read.
    for (const res of [seen, entry, list]) expect(res.text).not.toMatch(/secret|55501234/i);

    // The organizer's guest list keeps every answer.
    const guests = await request(app).get(`/api/organizer/events/${event.id}/attendees`).set(host);
    expect(guests.body.attendees[0].customAnswers).toEqual(customAnswers);

    // The guest sees all of their own answers; an answer to a deleted question is left out.
    const mine = await request(app)
      .get("/api/tickets")
      .set(await as("attendee"));
    const ticket = mine.body.tickets
      .flatMap((o: { items: { ticketCode: string }[] }) => o.items)
      .find((i: { ticketCode: string }) => i.ticketCode === code);
    expect(ticket.answers).toEqual([
      { label: "Shirt size", value: "L" },
      { label: "Allergies", value: "SECRET-NUTS" },
      { label: "How did you hear?", value: "SECRET-AD" },
      { label: "Shirt size", value: "M" },
    ]);
    expect(ticket).not.toHaveProperty("customAnswers");
    expect(mine.text).not.toContain("privateDetails");

    // The organizer changes the choice on a live event: no review, and only for their own event.
    const before = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    const change = (who: object, questionId: string, showToStaff: boolean) =>
      request(app)
        .patch(`/api/events/${event.id}/staff-questions`)
        .set(who)
        .send({ questionId, showToStaff });
    const changed = await change(host, "1", false);
    expect(changed.body.questions).toHaveLength(10);
    expect(changed.body.questions[5]).toEqual({ id: "1", label: "Shirt size", showToStaff: false });
    expect((await look()).body.ticket.customAnswers).toEqual({ "Shirt size": "M" });
    const listed = await request(app).get(`/api/events/${event.id}/staff`).set(host);
    expect(listed.body.questions).toEqual(changed.body.questions);
    const after = await db.event.findUniqueOrThrow({ where: { id: event.id } });
    expect(after.status).toBe(before.status);
    expect((await change(host, "nope", true)).status).toBe(404);

    // Standard details: hidden until turned on, and staff get the age, never the birth date.
    const standard = { "Gender / ເພດ": "Women", "Date of birth / ວັນເດືອນປີເກີດ": "2001-02-03" };
    await db.orderItem.update({
      where: { ticketCode: code },
      data: { attendeeName: "Noy", customAnswers: { ...customAnswers, ...standard } },
    });
    expect((await look()).body.ticket.customAnswers).toEqual({ "Shirt size": "M" });
    await change(host, "buyer:gender", true);
    const withAge = await change(host, "buyer:age", true);
    expect(withAge.body.questions.slice(0, 5)).toEqual([
      { id: "buyer:name", label: "Name / ຊື່", showToStaff: true },
      { id: "buyer:phone", label: "Phone / ເບີໂທ", showToStaff: false },
      { id: "buyer:email", label: "Email / ອີເມວ", showToStaff: false },
      { id: "buyer:gender", label: "Gender / ເພດ", showToStaff: true },
      { id: "buyer:age", label: "Age / ອາຍຸ", showToStaff: true },
    ]);
    const withStandard = await look();
    expect(withStandard.body.ticket.customAnswers).toEqual({
      "Shirt size": "M",
      "Gender / ເພດ": "Women",
      "Age / ອາຍຸ": ageFrom("2001-02-03"),
    });
    expect(withStandard.text).not.toMatch(/2001-02-03|secret|55501234/i);
    // The organizer may also show the guest's phone and email. The name is always shown.
    await change(host, "buyer:phone", true);
    await change(host, "buyer:email", true);
    expect((await look()).body.ticket.customAnswers).toMatchObject({
      "Phone / ເບີໂທ": "+8562055501234",
      "Email / ອີເມວ": "secret@test.local",
    });
    // The name shows unless the organizer turns it off, and never stops other choices.
    const named = (await look()).body.ticket.attendeeName;
    expect(named).toBe("Noy");
    const nameless = await change(host, "buyer:name", false);
    expect(nameless.body.questions.slice(0, 2)).toMatchObject([
      { id: "buyer:name", showToStaff: false },
      { id: "buyer:phone", showToStaff: true },
    ]);
    expect((await look()).body.ticket.attendeeName).toBeNull();
    const rows = await request(app).get(`/api/checkins?eventId=${event.id}`).set(link);
    expect(rows.body.checkIns[0].attendeeName).toBeNull();
    // Signed in, the organizer still sees it.
    const own = await request(app).get(`/api/checkins?eventId=${event.id}`).set(host);
    expect(own.body.checkIns[0].attendeeName).toBe(named);
    await change(host, "buyer:name", true);
    expect((await look()).body.ticket.attendeeName).toBe(named);
    // Contact details alone do not stop fast mode; anything staff must act on does.
    expect((await look()).body.ticket.mustRead).toBe(true);
    for (const id of ["1", "4", "5", "buyer:gender", "buyer:age"]) await change(host, id, false);
    const contactOnly = (await look()).body.ticket;
    expect(Object.keys(contactOnly.customAnswers)).toEqual(["Phone / ເບີໂທ", "Email / ອີເມວ"]);
    expect(contactOnly.mustRead).toBe(false);
    await change(host, "buyer:age", true);
    expect((await look()).body.ticket.mustRead).toBe(true);
    await change(host, "4", true);
    await change(host, "buyer:phone", false);
    // No longer asked: no switch, and nothing shown.
    await db.event.update({ where: { id: event.id }, data: { buyerFields: ["gender"] } });
    const fewer = await request(app).get(`/api/events/${event.id}/staff`).set(host);
    expect(fewer.body.questions.map((x: { id: string }) => x.id)).not.toContain("buyer:age");
    expect((await look()).text).not.toMatch(/secret|55501234/i);
    expect((await look()).body.ticket.customAnswers).not.toHaveProperty("Age / ອາຍຸ");
    expect((await change(host, "buyer:age", true)).status).toBe(404);
    await change(host, "buyer:gender", false);

    expect((await change(await as("attendee"), "2", true)).status).toBe(403);
    expect((await change(link, "2", true)).status).toBe(401);

    await setQuestions([q("1", "Shirt size")]);
    expect((await look()).body.ticket.customAnswers).toBeNull();
  });

  it("closes check-in when a standard event is over, but still shows who came", async () => {
    const { event, code } = await ticketCode("Free");
    const host = await as("gate-host");
    const day = (offset: number) =>
      new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
    const set = (offset: number) =>
      db.event.update({
        where: { id: event.id },
        data: {
          dateType: "flexible",
          startDate: new Date(day(-5)),
          endDate: new Date(day(offset)),
          startTime: "09:00",
          endTime: "17:00",
        },
      });
    const look = async () =>
      (await request(app).get(`/api/checkins/lookup/${code}`).set(host)).body.ticket;
    const attendees = async () =>
      (await request(app).get(`/api/organizer/events/${event.id}/attendees`).set(host)).body;
    const walkin = () =>
      request(app)
        .post(`/api/organizer/events/${event.id}/walkin`)
        .set(host)
        .send({ attendeeName: "Late", quantity: 1, selectedDate: day(0), markCheckedIn: true });
    await db.eventDate.deleteMany({ where: { eventId: event.id } });
    await set(-1);
    expect(await look()).toMatchObject({ endedOn: day(-1), alreadyCheckedIn: false });
    expect((await attendees()).checkInEndedOn).toBe(day(-1));
    const late = await scan({ ticketCode: code, eventId: event.id });
    expect(late.status).toBe(409);
    expect(late.body.error).toContain(day(-1).split("-").reverse().join("/"));
    expect((await walkin()).status).toBe(409);
    expect(await db.checkIn.count({ where: { orderItem: { ticketCode: code } } })).toBe(0);

    await set(0);
    expect((await look()).endedOn).toBeNull();
    expect((await scan({ ticketCode: code, eventId: event.id })).status).toBe(201);
    expect((await walkin()).status).toBe(201);
    await set(-1);
    expect((await scan({ ticketCode: code, eventId: event.id })).body.status).toBe(
      "already_checked_in",
    );
  });

  it("opens check-in at midnight, or the evening before a start in the small hours", () => {
    const opens = (lao: string, startTime: string | null, dateType = "flexible") =>
      checkInOpensOn(
        { dateType, startDate: new Date("2026-12-30"), startTime, dates: [] },
        new Date(`${lao}:00+07:00`),
      );
    expect(opens("2026-12-29T23:59", "18:00")).toBe("2026-12-30");
    expect(opens("2026-12-29T23:59", "5:00 PM")).toBe("2026-12-30");
    expect(opens("2026-12-30T00:00", "18:00")).toBeNull();
    expect(opens("2026-12-30T00:00", null)).toBeNull();
    expect(opens("2026-12-29T18:29", "00:30")).toBe("2026-12-30");
    expect(opens("2026-12-29T18:30", "00:30")).toBeNull();
    expect(opens("2026-12-01T10:00", "18:00", "booking")).toBeNull();
  });

  it("shows a guest's ticket as over only when its last day is over", async () => {
    const at = (lao: string) => new Date(`${lao}:00+07:00`);
    const over = (lao: string, event = {}, order = {}) =>
      isTicketOver(
        {
          selectedDate: "2026-12-23",
          selectedTime: null,
          event: {
            dateType: "flexible",
            startDate: new Date("2026-12-23"),
            startTime: "18:00",
            endDate: null,
            endTime: "22:00",
            dates: [],
            ...event,
          },
          ...order,
        },
        at(lao),
      );
    expect(over("2026-12-23T23:59")).toBe(false);
    expect(over("2026-12-24T00:00")).toBe(true);
    // The date stored on the order is the first day; a longer event lets guests in until its last.
    const long = { endDate: new Date("2026-12-25"), endTime: "22:00" };
    expect(over("2026-12-25T21:00", long)).toBe(false);
    expect(over("2026-12-26T00:00", long)).toBe(true);
    // A party that ends at 02:00 is still on after midnight.
    expect(over("2026-12-24T01:59", { endTime: "02:00" })).toBe(false);
    expect(over("2026-12-24T02:00", { endTime: "02:00" })).toBe(true);
    expect(over("2026-12-24T01:59", { startTime: "6:00 PM", endTime: "2:00 AM" })).toBe(false);
    // Without an end time nobody is turned away in the middle of the night.
    expect(over("2026-12-24T05:59", { endTime: null })).toBe(false);
    expect(over("2026-12-24T06:00", { endTime: null })).toBe(true);
    // A booking has its own day, whatever the event's dates are.
    const booking = { dateType: "booking", endDate: new Date("2027-01-20") };
    expect(over("2026-12-23T23:00", booking)).toBe(false);
    expect(over("2026-12-24T08:00", booking)).toBe(true);
    expect(over("2026-12-24T00:30", booking, { selectedTime: "20:00 - 01:00" })).toBe(false);
    expect(over("2026-12-24T08:00", { startDate: null })).toBe(false);

    const { event } = await ticketCode("Free");
    const isOver = async () => {
      const res = await request(app)
        .get("/api/tickets")
        .set(await as("attendee"));
      return res.body.tickets.find((o: { eventId: string }) => o.eventId === event.id);
    };
    await db.event.update({
      where: { id: event.id },
      data: { startDate: new Date("2026-01-01"), endDate: new Date("2099-01-01") },
    });
    expect(await isOver()).toMatchObject({ isOver: false });
    await db.eventDate.deleteMany({ where: { eventId: event.id } });
    await db.event.update({ where: { id: event.id }, data: { endDate: new Date("2026-01-02") } });
    expect(await isOver()).toMatchObject({ isOver: true });
    expect(await isOver()).not.toHaveProperty("event");
  });

  it("keeps a session that runs past midnight open until it ends", () => {
    const at = (lao: string) => new Date(`${lao}:00+07:00`);
    const late = "20:00 - 01:00";
    expect(isBookedNow("2026-12-23", late, at("2026-12-23T19:00"))).toBe(true);
    expect(isBookedNow("2026-12-23", late, at("2026-12-24T00:30"))).toBe(true);
    expect(isBookedNow("2026-12-23", late, at("2026-12-24T01:00"))).toBe(false);
    expect(isBookedNow("2026-12-23", "09:00 - 11:00", at("2026-12-24T00:30"))).toBe(false);
    expect(isBookedNow("2026-12-23", null, at("2026-12-24T06:00"))).toBe(false);
    expect(isBookedNow("2026-12-24", null, at("2026-12-24T06:00"))).toBe(true);
  });

  it("tells staff which ticket of the order this is", async () => {
    const { code } = await ticketCode("Free");
    const { orderId, ...item } = await db.orderItem.findUniqueOrThrow({
      where: { ticketCode: code },
      select: { orderId: true, tierId: true, tierName: true, unitPriceKip: true },
    });
    const extra = (suffix: string, status: "valid" | "checked_in" | "refunded") =>
      db.orderItem.create({
        data: { ...item, orderId, status, ticketCode: `${code}-${suffix}` },
      });
    await extra("2", "checked_in");
    await extra("10", "valid");
    await extra("3", "refunded");
    const res = await request(app)
      .get(`/api/checkins/lookup/${code}-10`)
      .set(await as("gate-host"));
    expect(res.body.ticket.group).toEqual({ position: 3, total: 3, checkedIn: 1 });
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
