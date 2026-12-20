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
});
