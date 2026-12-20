import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";

const app = createApp();
const guest = { firstName: "Noy", lastName: "Phan", phone: "02055555555" };

describe("organizer chooses which buyer details to ask", () => {
  it("does not require email when the organizer turned it off", async () => {
    const owner = await as("fields-host");
    const event = await createEvent(app, owner, {
      requireEveryTicketInfo: true,
      buyerFields: ["gender", "dob"],
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 20 }],
    });
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).buyerFields).toEqual([
      "gender",
      "dob",
    ]);
    const ok = await request(app)
      .post("/api/tickets")
      .set(await as("fields-buyer-1"))
      .send({ eventId: event.id, tierId: event.tiers[0].id, quantity: 1, attendees: [guest] });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);

    // Name and phone are always required.
    const noPhone = await request(app)
      .post("/api/tickets")
      .set(await as("fields-buyer-2"))
      .send({
        eventId: event.id,
        tierId: event.tiers[0].id,
        quantity: 1,
        attendees: [{ ...guest, phone: "" }],
      });
    expect(noPhone.status).toBe(422);
  });

  it("still asks for email on events saved before the choice existed", async () => {
    const owner = await as("fields-host-2");
    const event = await createEvent(app, owner, {
      requireEveryTicketInfo: true,
      tiers: [{ name: "Free", priceKip: 0, quantityTotal: 20 }],
    });
    const res = await request(app)
      .post("/api/tickets")
      .set(await as("fields-buyer-3"))
      .send({ eventId: event.id, tierId: event.tiers[0].id, quantity: 1, attendees: [guest] });
    expect(res.status).toBe(422);

    // Turning every optional field off is stored and can be cleared again.
    await db.user.create({ data: { authId: "fields-admin", role: "admin" } });
    const admin = await as("fields-admin");
    const off = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin)
      .send({ buyerFields: [] });
    expect(off.status).toBe(200);
    const cleared = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin)
      .send({ buyerFields: null });
    expect(cleared.status).toBe(200);
  });
});
