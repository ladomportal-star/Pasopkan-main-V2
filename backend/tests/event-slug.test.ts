import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";
import { backfillEventSlugs, slugify } from "../src/services/event-slug.service.ts";

const app = createApp();

describe("event web address uses the event name", () => {
  it("builds readable slugs, Lao included", () => {
    expect(slugify("Lookpherng MakeUP")).toBe("lookpherng-makeup");
    expect(slugify("  Flower Cake & Sips! ")).toBe("flower-cake-sips");
    expect(slugify("ພູເກົ້ານາງ 2 ມື້ 1 ຄືນ")).toBe("ພູເກົ້ານາງ-2-ມື້-1-ຄືນ");
    expect(slugify("!!!")).toBe("event");
  });

  it("gives each new event a unique slug and opens the event by it", async () => {
    const owner = await as("slug-host");
    const first = await createEvent(app, owner, { title: "Slug Pizza Workshop" });
    const second = await createEvent(app, owner, { title: "Slug Pizza  workshop" });
    const [a, b] = await Promise.all(
      [first.id, second.id].map((id) => db.event.findUniqueOrThrow({ where: { id } })),
    );
    expect(a.slug).toBe("slug-pizza-workshop");
    expect(b.slug).toBe("slug-pizza-workshop-2");

    const byName = await request(app).get("/api/events/slug-pizza-workshop");
    expect(byName.status).toBe(200);
    expect(byName.body.event.id).toBe(first.id);
    // Old links by id keep working.
    const byId = await request(app).get(`/api/events/${first.id}`);
    expect(byId.body.event.slug).toBe("slug-pizza-workshop");
  });

  it("follows the title while a draft, then stays fixed once on sale", async () => {
    const owner = await as("slug-host-2");
    const draft = await createEvent(app, owner, { title: "Slug Draft Name", status: "draft" });
    const renamed = await request(app)
      .put(`/api/events/${draft.id}`)
      .set(owner)
      .send({ title: "Slug Better Name" });
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
    expect((await db.event.findUniqueOrThrow({ where: { id: draft.id } })).slug).toBe(
      "slug-better-name",
    );

    const live = await createEvent(app, owner, { title: "Slug Live Name" });
    await db.user.create({ data: { authId: "slug-admin", role: "admin" } });
    const edit = await request(app)
      .put(`/api/events/${live.id}`)
      .set(await as("slug-admin"))
      .send({ title: "Slug Live Renamed" });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect((await db.event.findUniqueOrThrow({ where: { id: live.id } })).slug).toBe(
      "slug-live-name",
    );
  });

  it("backfills events saved before slugs existed, published ones first", async () => {
    const owner = await as("slug-host-3");
    const draft = await createEvent(app, owner, { title: "Slug Old Event", status: "draft" });
    const live = await createEvent(app, owner, { title: "Slug Old Event" });
    await db.event.updateMany({ where: { id: { in: [draft.id, live.id] } }, data: { slug: null } });
    expect(await backfillEventSlugs()).toBeGreaterThanOrEqual(2);
    expect((await db.event.findUniqueOrThrow({ where: { id: live.id } })).slug).toBe(
      "slug-old-event",
    );
    expect((await db.event.findUniqueOrThrow({ where: { id: draft.id } })).slug).toBe(
      "slug-old-event-2",
    );
  });
});
