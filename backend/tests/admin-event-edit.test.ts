import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";

const app = createApp();
const img = (owner: string, n: number) =>
  `storage://listing-media/${owner}/0000000${n}-0000-4000-8000-000000000000.png`;

describe("admin edits an organizer's live event", () => {
  it("keeps the organizer's images and only accepts new images the editor uploaded", async () => {
    const owner = await as("edit-host");
    const event = await createEvent(app, owner, {
      coverImageUrl: img("edit-host", 1),
      galleryUrls: [img("edit-host", 2)],
    });
    expect(event.status).toBe("published");
    await db.user.create({ data: { authId: "edit-admin", role: "admin" } });
    const admin = await as("edit-admin");

    const saved = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin)
      .send({
        title: "Edited by admin",
        coverImageUrl: img("edit-host", 1),
        galleryUrls: [img("edit-host", 2), img("edit-admin", 3)],
        termsAccepted: true,
      });
    expect(saved.status).toBe(200);
    expect(saved.body.event.title).toBe("Edited by admin");

    // An image from someone else that is not already on this event is still refused.
    const foreign = await request(app)
      .put(`/api/events/${event.id}`)
      .set(admin)
      .send({ galleryUrls: [img("someone-else", 4)] });
    expect(foreign.status).toBe(403);
  });

  it("saves an edit after tickets were ordered, keeping orders on their ticket type", async () => {
    const owner = await as("sold-host");
    const event = await createEvent(app, owner, {
      tiers: [{ name: "General", priceKip: 0, quantityTotal: 10 }],
    });
    const tierId = event.tiers[0].id;
    const order = await request(app)
      .post("/api/tickets")
      .set(await as("sold-buyer"))
      .send({ eventId: event.id, tierId, quantity: 2 });
    expect(order.status, JSON.stringify(order.body)).toBe(200);
    await db.user.create({ data: { authId: "sold-admin", role: "admin" } });
    const admin = await as("sold-admin");
    const put = (tiers: unknown[]) =>
      request(app).put(`/api/events/${event.id}`).set(admin).send({ title: "Edited", tiers });

    // Same tier re-sent with a new name and more places, plus a new tier: saved in place.
    const saved = await put([
      { name: "General entry", priceKip: 0, quantityTotal: 20, sortOrder: 0 },
      { name: "VIP", priceKip: 50000, quantityTotal: 5, sortOrder: 1 },
    ]);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const tiers = await db.ticketTier.findMany({
      where: { eventId: event.id },
      orderBy: { sortOrder: "asc" },
    });
    expect(tiers.map((t) => [t.name, t.quantityTotal])).toEqual([
      ["General entry", 20],
      ["VIP", 5],
    ]);
    expect(tiers[0].id).toBe(tierId);

    // Sold tiers keep their price, are not removed, and cannot drop below what they sold.
    expect((await put([{ name: "General", priceKip: 1000, quantityTotal: 20 }])).status).toBe(409);
    expect((await put([{ name: "General", priceKip: 0, quantityTotal: 1 }])).status).toBe(409);
    expect((await put([])).status).toBe(409);
  });
});
