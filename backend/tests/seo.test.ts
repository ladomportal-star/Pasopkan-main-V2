import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { as } from "./helpers/auth.ts";
import { createEvent } from "./helpers/seed.ts";

const app = createApp();

async function eventWithSecrets(status = "published") {
  const hostUid = `seo-host-${randomUUID()}`;
  const event = await createEvent(app, await as(hostUid), {
    status,
    coupons: [{ code: "SECRET50", discountType: "percent", discountValue: 50 }],
  });
  const user = await db.user.findUniqueOrThrow({ where: { authId: hostUid } });
  await db.organizer.update({
    where: { userId: user.id },
    data: { bankName: "BCEL", accountNumber: "010-12-00-1234567", accountHolder: "Host" },
  });
  return event;
}

const leaks = (body: unknown) => {
  const json = JSON.stringify(body);
  return ["010-12-00-1234567", "BCEL", "SECRET50", "accountNumber", '"userId"'].filter((s) =>
    json.includes(s),
  );
};

describe("public event pages", () => {
  it("lets a guest open a published event without exposing payout details or coupon codes", async () => {
    const event = await eventWithSecrets();
    const res = await request(app).get(`/api/events/${event.id}`);
    expect(res.status).toBe(200);
    expect(res.body.event.title).toBe("That Luang Festival");
    expect(res.body.event.organizer.name).toBe("Host");
    expect(res.body.event.hasCoupons).toBe(true);
    expect(leaks(res.body)).toEqual([]);

    const list = await request(app).get("/api/events?limit=100");
    expect(list.status).toBe(200);
    expect(leaks(list.body)).toEqual([]);
  });

  it("still hides drafts from guests", async () => {
    const draft = await eventWithSecrets("draft");
    expect((await request(app).get(`/api/events/${draft.id}`)).status).toBe(404);
  });

  it("keeps other event routes behind login", async () => {
    const event = await eventWithSecrets();
    expect((await request(app).get(`/api/events/${event.id}/staff`)).status).toBe(401);
    expect((await request(app).get(`/api/events/${event.id}/coupons/SECRET50`)).status).toBe(401);
  });

  it("checks a promo code for a signed-in buyer, by exact code only", async () => {
    const event = await eventWithSecrets();
    const buyer = await as(`seo-buyer-${randomUUID()}`);
    const ok = await request(app).get(`/api/events/${event.id}/coupons/secret50`).set(buyer);
    expect(ok.status).toBe(200);
    expect(ok.body.coupon).toMatchObject({ code: "SECRET50", discountValue: 50 });
    expect(ok.body.coupon).not.toHaveProperty("redeemedCount");
    expect((await request(app).get(`/api/events/${event.id}/coupons/NOPE`).set(buyer)).status).toBe(
      404,
    );
    await db.coupon.updateMany({ where: { eventId: event.id }, data: { isActive: false } });
    expect(
      (await request(app).get(`/api/events/${event.id}/coupons/SECRET50`).set(buyer)).status,
    ).toBe(404);
  });
});

describe("sitemap", () => {
  it("lists static pages and public events, not drafts", async () => {
    const live = await eventWithSecrets();
    const draft = await eventWithSecrets("draft");
    const res = await request(app).get("/api/seo/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/application\/xml/);
    expect(res.text).toContain("<loc>https://www.pasopkan.la/</loc>");
    expect(res.text).toContain("<loc>https://www.pasopkan.la/category/festival</loc>");
    const slugOf = async (id: string) =>
      (await db.event.findUniqueOrThrow({ where: { id } })).slug!;
    // Event links use the event name, not the id.
    expect(res.text).toContain(`<loc>https://www.pasopkan.la/event/${await slugOf(live.id)}</loc>`);
    expect(res.text).not.toContain(`/event/${await slugOf(draft.id)}<`);
  });
});

describe("the website's own address", () => {
  const read = (path: string) =>
    readFileSync(new URL(`../../frontend/${path}`, import.meta.url), "utf8");

  it("is the one that answers itself, everywhere search engines read it", () => {
    // pasopkan.la forwards to www.pasopkan.la, so it must not be given as the main address.
    for (const file of ["index.html", "middleware.ts", "public/robots.txt"])
      expect(read(file), file).not.toContain("https://pasopkan.la");
    for (const file of ["middleware.ts", "src/components/SEO.tsx"])
      expect(read(file), file).toContain("SITE_ORIGIN = 'https://www.pasopkan.la'");
    expect(read("public/robots.txt")).toContain("Sitemap: https://www.pasopkan.la/sitemap.xml");
  });

  it("does not name the home page as the original of every page", () => {
    expect(read("index.html")).not.toMatch(/<link rel="canonical"|<meta property="og:url"/);
  });
});
