import { createHmac, randomBytes } from "node:crypto";
import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => new Map<string, { payloadHash: string; status: string }>());
const deliveries = vi.hoisted(() => ({
  create: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
}));
vi.mock("../src/lib/prisma.ts", () => ({ prisma: { smsHookDelivery: deliveries } }));

const key = randomBytes(32);
process.env.SUPABASE_SEND_SMS_HOOK_SECRET = `v1,whsec_${key.toString("base64")}`;
process.env.WENOVA_SMS_TOKEN = "test-token";
process.env.WENOVA_SMS_SCRIPT_ID = "";
process.env.WENOVA_SMS_HEADER = "WNV-OTP";
process.env.WENOVA_SMS_API_URL = "https://apimicroservices.wenova.fun/sms/package";
const { deliverSmsHook } = await import("../src/services/sms-hook.service.ts");
const { default: smsHookRoutes } = await import("../src/routes/sms-hook.routes.ts");
const { logger } = await import("../src/utils/logger.ts");

function signed(body: object, id = "msg_test_1", time = Math.floor(Date.now() / 1000)) {
  const raw = JSON.stringify(body);
  const signature = createHmac("sha256", key).update(`${id}.${time}.${raw}`).digest("base64");
  return { raw, id, time, signature: `v1,${signature}` };
}

async function postSigned(payload: ReturnType<typeof signed>, signature = payload.signature) {
  try {
    await deliverSmsHook(Buffer.from(payload.raw), {
      id: payload.id,
      timestamp: String(payload.time),
      signature,
    });
    return { status: 200, body: {} as { error?: { message: string } } };
  } catch (error) {
    return {
      status: (error as { status: number }).status,
      body: { error: { message: (error as Error).message } },
    };
  }
}

const phoneChange = {
  user: { phone: "+8562011111111" },
  sms: { phone: "+8562022222222", otp: "123456" },
};

describe("Supabase Send SMS hook -> Wenova", () => {
  beforeEach(() => {
    db.clear();
    vi.restoreAllMocks();
    deliveries.create.mockImplementation(
      async ({ data }: { data: { id: string; payloadHash: string } }) => {
        if (db.has(data.id)) throw { code: "P2002" };
        db.set(data.id, { payloadHash: data.payloadHash, status: "pending" });
      },
    );
    deliveries.findUnique.mockImplementation(
      async ({ where }: { where: { id: string } }) => db.get(where.id) ?? null,
    );
    deliveries.update.mockImplementation(async ({ where }: { where: { id: string } }) => {
      const record = db.get(where.id)!;
      record.status = "sent";
    });
    deliveries.delete.mockImplementation(async ({ where }: { where: { id: string } }) => {
      db.delete(where.id);
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            success: true,
            message: "Request successful",
            data: {},
            statusCode: 200,
          }),
      }),
    );
  });

  it("returns a JSON response to Supabase after successful SMS delivery", async () => {
    const app = express();
    app.use("/api", smsHookRoutes);
    const event = signed(phoneChange);
    const response = await request(app)
      .post("/api/auth-hooks/send-sms")
      .set("Content-Type", "application/json")
      .set("webhook-id", event.id)
      .set("webhook-timestamp", String(event.time))
      .set("webhook-signature", event.signature)
      .send(event.raw);

    expect(response.status).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json\b/);
    expect(response.body).toEqual({});
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends the new phone number, Supabase OTP, and package billing only once", async () => {
    const event = signed(phoneChange);
    expect((await postSigned(event)).status).toBe(200);
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("https://apimicroservices.wenova.fun/sms/package");
    expect(JSON.parse(String(options?.body))).toEqual({
      header: "WNV-OTP",
      phoneNumber: "2022222222",
      message: "Pasopkan verification code: 123456",
      token: "test-token",
      usePackage: true,
    });
    expect((await postSigned(event)).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(["8562033334444", "+8562033334444", "02033334444", "2033334444"])(
    "accepts a valid Lao recipient in the %s format",
    async (phone) => {
      expect((await postSigned(signed({ user: { phone }, sms: { otp: "012345" } }))).status).toBe(
        200,
      );
      const [, options] = vi.mocked(fetch).mock.calls[0];
      expect(JSON.parse(String(options?.body))).toMatchObject({
        phoneNumber: "2033334444",
        message: "Pasopkan verification code: 012345",
      });
    },
  );

  it("uses the account phone when optional recipient fields are blank", async () => {
    const event = signed({
      user: { phone: "+8562033334444", phone_change: "" },
      sms: { phone: "", otp: "123456" },
    });
    expect((await postSigned(event)).status).toBe(200);
    const [, options] = vi.mocked(fetch).mock.calls[0];
    expect(JSON.parse(String(options?.body)).phoneNumber).toBe("2033334444");
  });

  it("also accepts Wenova's gateway result code on confirmed success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, data: { resultCode: 20000 } }),
      }),
    );
    const event = signed(phoneChange);
    expect((await postSigned(event)).status).toBe(200);
    expect(db.get(event.id)?.status).toBe("sent");
  });

  it("accepts a documented success envelope with a generic success code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, code: 90001, data: {} }),
      }),
    );
    const event = signed(phoneChange);
    expect((await postSigned(event)).status).toBe(200);
    expect(db.get(event.id)?.status).toBe("sent");
  });

  it("rejects invalid signatures and stale timestamps without contacting Wenova", async () => {
    const event = signed(phoneChange);
    expect((await postSigned(event, "v1,invalid")).status).toBe(401);
    expect(
      (await postSigned(signed(phoneChange, "msg_stale", Math.floor(Date.now() / 1000) - 3600)))
        .status,
    ).toBe(401);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects malformed recipients and OTPs", async () => {
    const event = signed({ user: { phone: "+12025550123" }, sms: { otp: "123456" } });
    expect((await postSigned(event)).status).toBe(400);
    expect(
      (
        await postSigned(
          signed({ user: { phone: "+8562033334444" }, sms: { otp: "not-a-code" } }, "msg_bad_otp"),
        )
      ).status,
    ).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not mark a provider business error as delivered", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify({ success: false, data: { resultCode: 30105 } }),
      }),
    );
    const result = await postSigned(signed(phoneChange));
    expect(result.status).toBe(502);
    expect(result.body.error.message).toBe("SMS gateway rejected delivery");
    expect(db.size).toBe(0);
  });

  it("does not trust a success flag paired with a business error or HTTP failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true, code: 30105, data: {} }),
      }),
    );
    expect((await postSigned(signed(phoneChange, "msg_business_error"))).status).toBe(502);
    expect(db.size).toBe(0);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => JSON.stringify({ success: true, data: {} }),
      }),
    );
    expect((await postSigned(signed(phoneChange, "msg_http_error"))).status).toBe(502);
    expect(db.size).toBe(0);
  });

  it("holds an ambiguous timeout instead of paying twice", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    const event = signed(phoneChange);
    expect((await postSigned(event)).status).toBe(503);
    expect((await postSigned(event)).status).toBe(503);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(db.get(event.id)?.status).toBe("pending");
  });

  it("accepts a queued gateway response without sending the same hook twice", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({ success: true, code: 90001, data: { resultCode: null } }),
      }),
    );
    const event = signed(phoneChange);
    expect((await postSigned(event)).status).toBe(200);
    expect((await postSigned(event)).status).toBe(200);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(db.get(event.id)?.status).toBe("sent");
  });

  it("holds a success flag without the documented data object", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ success: true }),
      }),
    );
    const event = signed(phoneChange);
    expect((await postSigned(event)).status).toBe(502);
    expect(db.get(event.id)?.status).toBe("pending");
  });
  it("logs why a non-JSON gateway reply failed, without the OTP or phone", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        headers: new Headers({ "content-type": "text/html" }),
        text: async () => "<html>Not Found: 2022222222 code 123456</html>",
      }),
    );
    const event = signed(phoneChange, "msg_html_reply");
    expect((await postSigned(event)).status).toBe(502);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ httpStatus: 404, contentType: "text/html" }),
      "Wenova SMS response was not JSON",
    );
    const logged = JSON.stringify(warn.mock.calls);
    expect(logged).toContain("Not Found");
    expect(logged).not.toContain("123456");
    expect(logged).not.toContain("2022222222");
  });

  it("logs the provider's rejection message and codes", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        text: async () =>
          JSON.stringify({ success: false, message: "Invalid token", statusCode: 401 }),
      }),
    );
    expect((await postSigned(signed(phoneChange, "msg_bad_token"))).status).toBe(502);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({
        httpStatus: 401,
        success: false,
        statusCode: 401,
        providerMessage: "Invalid token",
      }),
      "Wenova rejected SMS delivery",
    );
    expect(JSON.stringify(warn.mock.calls)).not.toContain("123456");
  });

  it("logs the network failure kind when the gateway is unreachable", async () => {
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValue(
          Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }),
        ),
    );
    expect((await postSigned(signed(phoneChange, "msg_dns"))).status).toBe(503);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ errorName: "TypeError", errorCode: "ENOTFOUND" }),
      "Wenova SMS request failed before a response",
    );
  });
});
