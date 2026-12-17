import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.ts";
import { db } from "../src/config/database.ts";
import { env } from "../src/config/env.ts";

const app = createApp();
const wa = env.whatsapp as { webhookVerifyToken: string; appSecret: string };
const SECRET = "test-app-secret";

beforeEach(() => {
  wa.webhookVerifyToken = "verify-me";
  wa.appSecret = SECRET;
});
afterEach(() => {
  wa.webhookVerifyToken = "";
  wa.appSecret = "";
});

const sign = (raw: string, secret = SECRET) =>
  `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;

function post(body: unknown, signature?: string) {
  const raw = JSON.stringify(body);
  return request(app)
    .post("/api/webhooks/whatsapp")
    .set("Content-Type", "application/json")
    .set("X-Hub-Signature-256", signature ?? sign(raw))
    .send(raw);
}

const receipt = (statuses: Array<Record<string, unknown>>) => ({
  object: "whatsapp_business_account",
  entry: [{ id: "waba", changes: [{ field: "messages", value: { statuses } }] }],
});

let seq = 0;
async function alert(wamid: string) {
  seq++;
  const user = await db.user.create({ data: { authId: `wa-hook-${seq}-${Date.now()}` } });
  return db.whatsAppMessage.create({
    data: {
      userId: user.id,
      kind: "order",
      dedupeKey: `hook-test:${seq}:${Date.now()}`,
      toPhone: "+8562055551234",
      template: "pasopkan_new_order",
      language: "en",
      params: [],
      status: "sent",
      providerMessageId: wamid,
    },
  });
}
const reload = (id: string) => db.whatsAppMessage.findUniqueOrThrow({ where: { id } });

describe("WhatsApp webhook verification (GET)", () => {
  it("echoes the challenge when the verify token matches", async () => {
    const res = await request(app).get("/api/webhooks/whatsapp").query({
      "hub.mode": "subscribe",
      "hub.verify_token": "verify-me",
      "hub.challenge": "12345",
    });
    expect(res.status).toBe(200);
    expect(res.text).toBe("12345");
  });

  it("refuses a wrong token, and refuses everything while no token is configured", async () => {
    const q = { "hub.mode": "subscribe", "hub.verify_token": "nope", "hub.challenge": "1" };
    expect((await request(app).get("/api/webhooks/whatsapp").query(q)).status).toBe(403);
    wa.webhookVerifyToken = "";
    const empty = { ...q, "hub.verify_token": "" };
    expect((await request(app).get("/api/webhooks/whatsapp").query(empty)).status).toBe(403);
  });
});

describe("WhatsApp delivery receipts (POST)", () => {
  it("rejects a missing or wrong signature, and is off without an app secret", async () => {
    const message = await alert("wamid.SIG");
    const body = receipt([{ id: "wamid.SIG", status: "delivered", timestamp: "1700000000" }]);
    expect((await post(body, "sha256=00")).status).toBe(401);
    expect((await post(body, sign(JSON.stringify(body), "other-secret"))).status).toBe(401);
    wa.appSecret = "";
    expect((await post(body)).status).toBe(503);
    expect((await reload(message.id)).deliveryStatus).toBeNull();
  });

  it("records delivered then read, with their times", async () => {
    const message = await alert("wamid.OK");
    const delivered = receipt([{ id: "wamid.OK", status: "delivered", timestamp: "1700000000" }]);
    expect((await post(delivered)).status).toBe(200);
    let row = await reload(message.id);
    expect(row.deliveryStatus).toBe("delivered");
    expect(row.deliveredAt?.getTime()).toBe(1700000000_000);

    await post(receipt([{ id: "wamid.OK", status: "read", timestamp: "1700000100" }]));
    row = await reload(message.id);
    expect(row.deliveryStatus).toBe("read");
    expect(row.readAt?.getTime()).toBe(1700000100_000);
  });

  it("never moves backwards when receipts arrive out of order", async () => {
    const message = await alert("wamid.ORDER");
    await post(receipt([{ id: "wamid.ORDER", status: "read", timestamp: "1700000200" }]));
    await post(receipt([{ id: "wamid.ORDER", status: "delivered", timestamp: "1700000100" }]));
    await post(receipt([{ id: "wamid.ORDER", status: "sent", timestamp: "1700000000" }]));
    await post(
      receipt([{ id: "wamid.ORDER", status: "failed", errors: [{ code: 131000, title: "x" }] }]),
    );
    const row = await reload(message.id);
    expect(row.deliveryStatus).toBe("read");
    expect(row.deliveryError).toBeNull();
  });

  it("stores the failure reason from WhatsApp", async () => {
    const message = await alert("wamid.FAIL");
    const res = await post(
      receipt([
        {
          id: "wamid.FAIL",
          status: "failed",
          timestamp: "1700000000",
          recipient_id: "8562055551234",
          errors: [
            {
              code: 131026,
              title: "Message undeliverable",
              error_data: { details: "Receiver is incapable of receiving this message" },
            },
          ],
        },
      ]),
    );
    expect(res.status).toBe(200);
    const row = await reload(message.id);
    expect(row.deliveryStatus).toBe("failed");
    expect(row.deliveryError).toBe(
      "code 131026: Message undeliverable: Receiver is incapable of receiving this message",
    );
    // Our own send status is unchanged: WhatsApp did accept the message.
    expect(row.status).toBe("sent");
  });

  it("accepts receipts for unknown messages and other webhook events without error", async () => {
    expect(
      (await post(receipt([{ id: "wamid.UNKNOWN", status: "failed", errors: [] }]))).status,
    ).toBe(200);
    const incoming = {
      object: "whatsapp_business_account",
      entry: [{ changes: [{ field: "messages", value: { messages: [{ id: "m", text: {} }] } }] }],
    };
    expect((await post(incoming)).status).toBe(200);
  });

  it("rejects a signed body that is not JSON", async () => {
    const raw = "not json";
    const res = await request(app)
      .post("/api/webhooks/whatsapp")
      .set("Content-Type", "application/json")
      .set("X-Hub-Signature-256", sign(raw))
      .send(raw);
    expect(res.status).toBe(400);
  });
});
