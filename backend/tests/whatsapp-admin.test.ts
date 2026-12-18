import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { maskPhone } from "../src/services/whatsapp-admin.service.ts";
import { as } from "./helpers/auth.ts";

const app = createApp();

async function admin() {
  const uid = `wa-admin-${randomUUID()}`;
  await db.user.create({ data: { authId: uid, email: `${uid}@test.local`, role: "admin" } });
  return as(uid);
}

type Seed = {
  status: string;
  deliveryStatus?: string | null;
  lastError?: string | null;
  deliveryError?: string | null;
  kind?: string;
  params?: string[];
};
async function message(seed: Seed) {
  const user = await db.user.create({
    data: { authId: `wa-org-${randomUUID()}`, firstName: "Noy", lastName: "Host" },
  });
  return db.whatsAppMessage.create({
    data: {
      userId: user.id,
      kind: seed.kind ?? "order",
      dedupeKey: `admin-test:${randomUUID()}`,
      toPhone: "+8562055551234",
      template: "pasopkan_new_order",
      language: "en",
      params: seed.params ?? ["2", "That Luang Concert", "PSK-1001", "200,000 Kip"],
      status: seed.status,
      deliveryStatus: seed.deliveryStatus ?? null,
      lastError: seed.lastError ?? null,
      deliveryError: seed.deliveryError ?? null,
    },
  });
}

beforeEach(async () => {
  await db.whatsAppMessage.deleteMany({});
});

describe("admin WhatsApp alerts", () => {
  it("is for admins only", async () => {
    const uid = `wa-user-${randomUUID()}`;
    await db.user.create({ data: { authId: uid, email: `${uid}@test.local` } });
    const res = await request(app)
      .get("/api/admin/whatsapp-messages")
      .set(await as(uid));
    expect(res.status).toBe(403);
    expect((await request(app).get("/api/admin/whatsapp-messages")).status).toBe(401);
  });

  it("lists alerts with one outcome each, the reason for failures, and a masked phone", async () => {
    await message({ status: "sent", deliveryStatus: "read" });
    await message({ status: "sent", deliveryStatus: "delivered" });
    await message({ status: "sent" });
    await message({
      status: "sent",
      deliveryStatus: "failed",
      deliveryError: "code 131026: Message undeliverable",
    });
    await message({ status: "failed", lastError: "Template not found" });
    await message({ status: "pending", lastError: "timeout" });
    await message({
      status: "sent",
      deliveryStatus: "delivered",
      kind: "booking",
      params: ["1", "Spa Day", "20/12/2026 14:00", "PSK-2002", "50,000 Kip"],
    });

    const res = await request(app)
      .get("/api/admin/whatsapp-messages")
      .set(await admin());
    expect(res.status).toBe(200);
    expect(res.body.summary).toMatchObject({
      total: 7,
      delivered: 3,
      read: 1,
      failed: 2,
      waiting: 1,
    });
    const outcomes = res.body.messages.map((m: { outcome: string }) => m.outcome).sort();
    expect(outcomes).toEqual([
      "delivered",
      "delivered",
      "failed",
      "failed",
      "read",
      "sent",
      "waiting",
    ]);

    const all = res.body.messages as Array<Record<string, string>>;
    expect(all.every((m) => m.phone === "+856 20 •••• 1234")).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain("55551234");
    const booking = all.find((m) => m.kind === "booking")!;
    expect(booking).toMatchObject({
      title: "Spa Day",
      when: "20/12/2026 14:00",
      orderNumber: "PSK-2002",
    });
    expect(all.find((m) => m.reason === "code 131026: Message undeliverable")?.outcome).toBe(
      "failed",
    );
    expect(all[0].organizer).toMatchObject({ name: "Noy Host" });
  });

  it("filters to failed or waiting alerts and pages through results", async () => {
    await message({ status: "sent", deliveryStatus: "delivered" });
    await message({ status: "failed", lastError: "bad number" });
    await message({ status: "sent", deliveryStatus: "failed", deliveryError: "code 131049" });
    await message({ status: "pending" });
    const auth = await admin();

    const failed = await request(app).get("/api/admin/whatsapp-messages?filter=failed").set(auth);
    expect(failed.body.messages.map((m: { outcome: string }) => m.outcome)).toEqual([
      "failed",
      "failed",
    ]);
    const waiting = await request(app).get("/api/admin/whatsapp-messages?filter=waiting").set(auth);
    expect(waiting.body.messages).toHaveLength(1);

    const first = await request(app).get("/api/admin/whatsapp-messages?limit=3").set(auth);
    expect(first.body.messages).toHaveLength(3);
    const next = await request(app)
      .get(`/api/admin/whatsapp-messages?limit=3&cursor=${first.body.nextCursor}`)
      .set(auth);
    expect(next.body.messages).toHaveLength(1);
    expect(next.body.nextCursor).toBeNull();
  });
});

describe("maskPhone", () => {
  it("keeps only the country, area and last four digits", () => {
    expect(maskPhone("+8562055551234")).toBe("+856 20 •••• 1234");
    expect(maskPhone("+66812345678")).toBe("+66 •••• 5678");
    expect(maskPhone("123")).toBe("••••");
  });
});
